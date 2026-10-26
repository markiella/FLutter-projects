const request = require('supertest');
const mongoose = require('mongoose');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Notification = require('../models/Notification');
const notifySvc = require('../services/notification.service');
const events = require('../services/notification.events');

const app = buildApp();
const auth = (t) => ({ Authorization: `Bearer ${t}` });

const admin = async (overrides = {}) => { const u = await createUser({ role: 'admin', ...overrides }); return { user: u, token: tokenFor(u) }; };
const stakeholder = async (dest = null, overrides = {}) => {
  const u = await createUser({ role: 'stakeholder', ...overrides });
  if (dest) { u.assignedDestinationId = dest._id; await u.save(); }
  return { user: u, token: tokenFor(u) };
};
const listFor = (userId, extra = {}) => Notification.find({ recipientId: userId, ...extra }).lean();

const createProposal = { name: 'Notif Falls', category: 'Waterfalls', location: { municipality: 'Naval' }, geoJson: { type: 'Point', coordinates: [124.4, 11.6] } };

describe('Notifications', () => {
  beforeAll(async () => { await db.startStandalone(); await Notification.init(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); jest.restoreAllMocks(); });

  // ─── Stakeholder → admins ─────────────────────────────────────────────────
  describe('admin recipients', () => {
    test('a create submission notifies every ACTIVE admin only — not suspended admins, tourists, stakeholders, or the submitter', async () => {
      const a1 = await admin();
      const a2 = await admin({ accountStatus: 'active' });
      const suspended = await admin({ accountStatus: 'suspended' });
      const tourist = await createUser({ role: 'tourist' });
      const other = await stakeholder();
      const s = await stakeholder();

      const res = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token))
        .send({ submissionType: 'create', proposedData: createProposal });
      expect(res.status).toBe(201);

      for (const a of [a1, a2]) {
        const n = await listFor(a.user._id);
        expect(n).toHaveLength(1);
        expect(n[0]).toMatchObject({ type: 'submission_created', category: 'submission', entityType: 'destination_submission', readAt: null });
        expect(String(n[0].entityId)).toBe(res.body.data._id);
        expect(n[0].message).toContain('Notif Falls');
      }
      expect(await Notification.countDocuments({ recipientId: { $in: [suspended.user._id, tourist._id, other.user._id, s.user._id] } })).toBe(0);
    });

    test('an admin document WITHOUT accountStatus (legacy) still counts as active', async () => {
      const legacy = await admin();
      await mongoose.connection.collection('users').updateOne({ _id: legacy.user._id }, { $unset: { accountStatus: '' } });
      const s = await stakeholder();
      await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
      expect(await Notification.countDocuments({ recipientId: legacy.user._id })).toBe(1);
    });

    test('edit proposal → submission_edit_proposed; resubmission → submission_resubmitted', async () => {
      const a = await admin();
      const dest = await createDestination({ name: 'Edit Me' });
      const s = await stakeholder(dest);

      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token))
        .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { description: 'x' } });
      expect(sub.status).toBe(201);
      expect((await listFor(a.user._id))[0]).toMatchObject({ type: 'submission_edit_proposed' });
      expect((await listFor(a.user._id))[0].message).toContain('Edit Me');

      await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/reject`).set(auth(a.token)).send({ reviewNotes: 'no' });
      const re = await request(app).post(`/api/v1/stakeholder/submissions/${sub.body.data._id}/resubmit`).set(auth(s.token)).send({ proposedData: { description: 'y' } });
      expect(re.status).toBe(200);
      const types = (await listFor(a.user._id)).map((n) => n.type).sort();
      expect(types).toEqual(['submission_edit_proposed', 'submission_resubmitted']);
    });

    test('a failed (invalid) submission creates NO notification', async () => {
      const a = await admin();
      const s = await stakeholder();
      const res = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: { category: 'Mountain' } });
      expect(res.status).toBe(400);
      expect(await Notification.countDocuments({ recipientId: a.user._id })).toBe(0);
    });
  });

  // ─── Review → stakeholder ─────────────────────────────────────────────────
  describe('review outcomes', () => {
    test('approve (create) → submission_approved to the submitter only; message says draft + assigned; no duplicate "assigned" notice', async () => {
      const a = await admin();
      const s = await stakeholder();
      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
      const res = await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/approve`).set(auth(a.token)).send({});
      expect(res.status).toBe(200);

      const mine = await listFor(s.user._id);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ type: 'submission_approved', category: 'submission' });
      expect(mine[0].message).toMatch(/draft/);
      expect(mine[0].message).toMatch(/assigned to you/);
      // the approving admin's only notification is the original submission alert
      expect((await listFor(a.user._id)).map((n) => n.type)).toEqual(['submission_created']);
    });

    test('approve (edit) → approved notification', async () => {
      const a = await admin();
      const dest = await createDestination({ name: 'Old' });
      const s = await stakeholder(dest);
      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'New' } });
      await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/approve`).set(auth(a.token)).send({});
      const mine = await listFor(s.user._id);
      expect(mine).toHaveLength(1);
      expect(mine[0].message).toMatch(/approved and applied/);
    });

    test('reject → submission_rejected with reviewer notes, correct target', async () => {
      const a = await admin();
      const s = await stakeholder();
      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
      const res = await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/reject`).set(auth(a.token)).send({ reviewNotes: 'Add a description please' });
      expect(res.status).toBe(200);
      const mine = await listFor(s.user._id);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ type: 'submission_rejected', entityType: 'destination_submission' });
      expect(String(mine[0].entityId)).toBe(sub.body.data._id);
      expect(mine[0].message).toContain('Add a description please');
    });

    test('a rejected review that FAILS (already reviewed) creates no second notification', async () => {
      const a = await admin();
      const s = await stakeholder();
      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
      await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/reject`).set(auth(a.token)).send({ reviewNotes: 'no' });
      const again = await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/reject`).set(auth(a.token)).send({ reviewNotes: 'no' });
      expect(again.status).toBe(400);
      expect(await Notification.countDocuments({ recipientId: s.user._id })).toBe(1);
    });
  });

  // ─── Account / assignment ─────────────────────────────────────────────────
  describe('assignment and account events', () => {
    test('assign, revoke, suspend, reactivate each notify the affected stakeholder', async () => {
      const a = await admin();
      const s = await stakeholder();
      const dest = await createDestination({ name: 'Given Beach' });

      expect((await request(app).patch(`/api/v1/admin/stakeholders/${s.user._id}/assign-destination`).set(auth(a.token)).send({ destinationId: String(dest._id) })).status).toBe(200);
      expect((await request(app).patch(`/api/v1/admin/stakeholders/${s.user._id}/revoke-destination`).set(auth(a.token))).status).toBe(200);
      expect((await request(app).patch(`/api/v1/admin/stakeholders/${s.user._id}/suspend`).set(auth(a.token))).status).toBe(200);
      expect((await request(app).patch(`/api/v1/admin/stakeholders/${s.user._id}/reactivate`).set(auth(a.token))).status).toBe(200);

      const types = (await listFor(s.user._id)).map((n) => n.type).sort();
      expect(types).toEqual(['account_reactivated', 'account_suspended', 'destination_assigned', 'destination_revoked']);
      const assigned = await Notification.findOne({ recipientId: s.user._id, type: 'destination_assigned' }).lean();
      expect(assigned.message).toContain('Given Beach');
      expect(String(assigned.entityId)).toBe(String(dest._id));
      // nothing leaks to the admin
      expect(await Notification.countDocuments({ recipientId: a.user._id })).toBe(0);
    });

    test('a failed assignment (destination already taken) sends nothing', async () => {
      const a = await admin();
      const dest = await createDestination();
      await stakeholder(dest);
      const s2 = await stakeholder();
      const res = await request(app).patch(`/api/v1/admin/stakeholders/${s2.user._id}/assign-destination`).set(auth(a.token)).send({ destinationId: String(dest._id) });
      expect(res.status).toBe(400);
      expect(await Notification.countDocuments({ recipientId: s2.user._id })).toBe(0);
    });

    test('approval-needs-attention notifies the OTHER active admins, never the acting admin', async () => {
      const actor = await admin();
      const peer = await admin();
      const suspended = await admin({ accountStatus: 'suspended' });
      const s = await stakeholder();
      const submission = { _id: new mongoose.Types.ObjectId(), submittedBy: s.user._id };
      await events.approvalNeedsAttention(submission, { name: 'Orphan Spot' }, actor.user._id);
      expect(await Notification.countDocuments({ recipientId: peer.user._id, type: 'approval_needs_attention' })).toBe(1);
      expect(await Notification.countDocuments({ recipientId: { $in: [actor.user._id, suspended.user._id] } })).toBe(0);
    });
  });

  // ─── Admin destination changes ────────────────────────────────────────────
  describe('admin changes to a destination', () => {
    test('update / publish / archive notify ONLY the stakeholder it is assigned to', async () => {
      const a = await admin();
      const dest = await createDestination({ name: 'Mine', publicationStatus: 'draft' });
      const s = await stakeholder(dest);
      const bystander = await stakeholder(await createDestination({ name: 'Not Mine' }));

      expect((await request(app).patch(`/api/v1/destinations/${dest._id}`).set(auth(a.token)).send({ description: 'changed' })).status).toBe(200);
      expect((await request(app).patch(`/api/v1/destinations/${dest._id}/publish`).set(auth(a.token))).status).toBe(200);
      expect((await request(app).patch(`/api/v1/destinations/${dest._id}/archive`).set(auth(a.token))).status).toBe(200);

      const types = (await listFor(s.user._id)).map((n) => n.type).sort();
      expect(types).toEqual(['destination_archived', 'destination_published', 'destination_updated']);
      expect(await Notification.countDocuments({ recipientId: bystander.user._id })).toBe(0);
    });

    test('changing a destination nobody is assigned to creates no notification at all', async () => {
      const a = await admin();
      await stakeholder(await createDestination());
      const free = await createDestination({ name: 'Unassigned' });
      const res = await request(app).patch(`/api/v1/destinations/${free._id}`).set(auth(a.token)).send({ description: 'x' });
      expect(res.status).toBe(200);
      expect(await Notification.countDocuments({})).toBe(0);
    });

    test('deleting an assigned destination notifies the stakeholder it was cleared from', async () => {
      const a = await admin();
      const dest = await createDestination({ name: 'Doomed' });
      const s = await stakeholder(dest);
      const res = await request(app).delete(`/api/v1/destinations/${dest._id}`).set(auth(a.token));
      expect(res.status).toBe(200);
      const mine = await listFor(s.user._id);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ type: 'destination_deleted', category: 'assignment', entityType: 'user' });
    });

    test('an approved EDIT does not additionally fire a "destination updated" notice', async () => {
      const a = await admin();
      const dest = await createDestination({ name: 'Old' });
      const s = await stakeholder(dest);
      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'New' } });
      await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/approve`).set(auth(a.token)).send({});
      expect((await listFor(s.user._id)).map((n) => n.type)).toEqual(['submission_approved']);
    });
  });

  // ─── Deduplication ────────────────────────────────────────────────────────
  describe('deduplication', () => {
    test('re-processing the same event never creates a second notification (approved, rejected, submitted)', async () => {
      const a = await admin();
      const s = await stakeholder();
      const submission = { _id: new mongoose.Types.ObjectId(), submittedBy: s.user._id, submissionType: 'create', proposedData: { name: 'Twice' }, reviewedAt: new Date(1700000000000), reviewNotes: 'n', createdAt: new Date(1700000000000) };
      for (let i = 0; i < 3; i++) {
        await events.submissionApproved(submission, { destination: { name: 'Twice' }, assigned: true });
        await events.submissionRejected(submission);
        await events.submissionSubmitted(submission, s.user);
      }
      expect(await Notification.countDocuments({ recipientId: s.user._id, type: 'submission_approved' })).toBe(1);
      expect(await Notification.countDocuments({ recipientId: s.user._id, type: 'submission_rejected' })).toBe(1);
      expect(await Notification.countDocuments({ recipientId: a.user._id })).toBe(1);
    });

    test('concurrent identical inserts race safely to exactly one document', async () => {
      const s = await stakeholder();
      const args = { recipients: [s.user._id], type: 'account_suspended', category: 'account', title: 't', message: 'm', dedupeKey: 'race-key' };
      await Promise.all(Array.from({ length: 8 }, () => notifySvc.notify(args)));
      expect(await Notification.countDocuments({ recipientId: s.user._id })).toBe(1);
    });

    test('a genuine second rejection of a resubmitted submission DOES notify again (different review time)', async () => {
      const s = await stakeholder();
      const base = { _id: new mongoose.Types.ObjectId(), submittedBy: s.user._id, submissionType: 'create', proposedData: { name: 'X' }, reviewNotes: 'r' };
      await events.submissionRejected({ ...base, reviewedAt: new Date(1700000000000) });
      await events.submissionRejected({ ...base, reviewedAt: new Date(1700000099000) });
      expect(await Notification.countDocuments({ recipientId: s.user._id })).toBe(2);
    });
  });

  // ─── Failure isolation ────────────────────────────────────────────────────
  describe('failure handling', () => {
    test('a notification write failure does not fail the operation, and IS logged and counted', async () => {
      const a = await admin();
      const s = await stakeholder();
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.spyOn(Notification, 'updateOne').mockRejectedValue(new Error('db down'));
      const before = notifySvc.stats.failures;

      const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
      expect(sub.status).toBe(201); // the submission itself succeeded
      const rej = await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/reject`).set(auth(a.token)).send({ reviewNotes: 'x' });
      expect(rej.status).toBe(200);

      expect(notifySvc.stats.failures).toBeGreaterThan(before);
      expect(errSpy.mock.calls.some((c) => String(c[0]).includes('[notification]'))).toBe(true);
      const SubModel = require('../models/DestinationSubmission');
      expect((await SubModel.findById(sub.body.data._id)).status).toBe('rejected'); // real state committed
    });

    test('a failure resolving recipients or names does not fail the operation either', async () => {
      await admin();
      const s = await stakeholder();
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const User = require('../models/User');
      const orig = User.find.bind(User);
      jest.spyOn(User, 'find').mockImplementation((...args) => {
        if (args[0] && args[0].role === 'admin') throw new Error('lookup exploded');
        return orig(...args);
      });
      const res = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
      expect(res.status).toBe(201);
      expect(errSpy.mock.calls.some((c) => String(c[0]).includes('submissionSubmitted'))).toBe(true);
    });
  });

  // ─── Endpoints ────────────────────────────────────────────────────────────
  describe('endpoints and authorization', () => {
    const seed = async (recipientId, n, extra = {}) => {
      for (let i = 0; i < n; i++) {
        await Notification.create({ recipientId, type: 'account_reactivated', category: 'account', title: `t${i}`, message: `m${i}`, dedupeKey: `k${recipientId}-${i}-${Math.random()}`, ...extra });
      }
    };

    test('unauthenticated → 401; tourist → 200 (F14: tourists have a notification feed too); suspended stakeholder → 403 (existing blocking preserved)', async () => {
      expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
      const tourist = await createUser({ role: 'tourist' });
      expect((await request(app).get('/api/v1/notifications').set(auth(tokenFor(tourist)))).status).toBe(200);
      const sus = await stakeholder(null, { accountStatus: 'suspended' });
      expect((await request(app).get('/api/v1/notifications').set(auth(sus.token))).status).toBe(403);
      expect((await request(app).get('/api/v1/notifications/unread-count').set(auth(sus.token))).status).toBe(403);
    });

    test('a user sees ONLY their own notifications; sensitive fields are not exposed', async () => {
      const a = await admin(); const s1 = await stakeholder(); const s2 = await stakeholder();
      await seed(s1.user._id, 2); await seed(s2.user._id, 3); await seed(a.user._id, 1);
      const r1 = await request(app).get('/api/v1/notifications').set(auth(s1.token));
      expect(r1.status).toBe(200);
      expect(r1.body.total).toBe(2);
      expect(r1.body.unreadCount).toBe(2);
      const item = r1.body.data[0];
      expect(Object.keys(item).sort()).toEqual(['_id', 'category', 'createdAt', 'entityId', 'entityType', 'message', 'readAt', 'title', 'type']);
      expect(JSON.stringify(r1.body)).not.toMatch(/dedupeKey|recipientId/);
      expect((await request(app).get('/api/v1/notifications').set(auth(a.token))).body.total).toBe(1);
    });

    test('cross-user access is impossible: marking another user\'s notification → 404 and it stays unread', async () => {
      const s1 = await stakeholder(); const s2 = await stakeholder(); const a = await admin();
      await seed(s1.user._id, 1);
      const target = await Notification.findOne({ recipientId: s1.user._id });
      for (const t of [s2.token, a.token]) {
        expect((await request(app).patch(`/api/v1/notifications/${target._id}/read`).set(auth(t))).status).toBe(404);
      }
      expect((await Notification.findById(target._id)).readAt).toBeNull();
      // a client-supplied recipient is ignored
      const res = await request(app).get(`/api/v1/notifications?recipientId=${s1.user._id}`).set(auth(s2.token));
      expect(res.body.total).toBe(0);
    });

    test('mark one read (idempotent, keeps first read time), unread-count, mark all read', async () => {
      const s = await stakeholder();
      await seed(s.user._id, 3);
      const first = await Notification.findOne({ recipientId: s.user._id });
      expect((await request(app).get('/api/v1/notifications/unread-count').set(auth(s.token))).body.data.count).toBe(3);

      const r1 = await request(app).patch(`/api/v1/notifications/${first._id}/read`).set(auth(s.token));
      expect(r1.status).toBe(200);
      expect(r1.body.data.readAt).toBeTruthy();
      await new Promise((r) => setTimeout(r, 15));
      const r2 = await request(app).patch(`/api/v1/notifications/${first._id}/read`).set(auth(s.token));
      expect(r2.body.data.readAt).toBe(r1.body.data.readAt);
      expect((await request(app).get('/api/v1/notifications/unread-count').set(auth(s.token))).body.data.count).toBe(2);

      const all = await request(app).patch('/api/v1/notifications/read-all').set(auth(s.token));
      expect(all.body.data.updated).toBe(2);
      expect((await request(app).get('/api/v1/notifications/unread-count').set(auth(s.token))).body.data.count).toBe(0);
    });

    test('read-all only touches the caller\'s notifications', async () => {
      const s1 = await stakeholder(); const s2 = await stakeholder();
      await seed(s1.user._id, 2); await seed(s2.user._id, 2);
      await request(app).patch('/api/v1/notifications/read-all').set(auth(s1.token));
      expect(await Notification.countDocuments({ recipientId: s2.user._id, readAt: null })).toBe(2);
    });

    test('filters (unread, category), pagination, newest first; invalid input → 400', async () => {
      const s = await stakeholder();
      await seed(s.user._id, 3);
      await Notification.create({ recipientId: s.user._id, type: 'submission_approved', category: 'submission', title: 'S', message: 'S', dedupeKey: 'cat', readAt: new Date() });
      const sub = await request(app).get('/api/v1/notifications?category=submission').set(auth(s.token));
      expect(sub.body.total).toBe(1);
      expect((await request(app).get('/api/v1/notifications?unread=true').set(auth(s.token))).body.total).toBe(3);
      const p1 = await request(app).get('/api/v1/notifications?limit=3&page=1').set(auth(s.token));
      const p2 = await request(app).get('/api/v1/notifications?limit=3&page=2').set(auth(s.token));
      expect(p1.body.count).toBe(3); expect(p2.body.count).toBe(1);
      const times = p1.body.data.map((n) => +new Date(n.createdAt));
      expect([...times].sort((x, y) => y - x)).toEqual(times);
      expect((await request(app).get('/api/v1/notifications?category=bogus').set(auth(s.token))).status).toBe(400);
      expect((await request(app).get('/api/v1/notifications?limit=500').set(auth(s.token))).status).toBe(400);
      expect((await request(app).patch('/api/v1/notifications/not-an-id/read').set(auth(s.token))).status).toBe(400);
    });

    test('no client endpoint can create a notification', async () => {
      const s = await stakeholder();
      expect((await request(app).post('/api/v1/notifications').set(auth(s.token)).send({ title: 'x' })).status).toBe(404);
    });
  });

  // ─── Regression ───────────────────────────────────────────────────────────
  test('the whole submit → reject → resubmit → approve journey still works and yields the expected notification trail', async () => {
    const a = await admin();
    const s = await stakeholder();
    const sub = await request(app).post('/api/v1/stakeholder/submissions').set(auth(s.token)).send({ submissionType: 'create', proposedData: createProposal });
    await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/reject`).set(auth(a.token)).send({ reviewNotes: 'fix' });
    const re = await request(app).post(`/api/v1/stakeholder/submissions/${sub.body.data._id}/resubmit`).set(auth(s.token)).send({ proposedData: { ...createProposal, description: 'better' } });
    expect(re.status).toBe(200);
    const ap = await request(app).patch(`/api/v1/admin/destination-submissions/${sub.body.data._id}/approve`).set(auth(a.token)).send({});
    expect(ap.status).toBe(200);
    expect((await listFor(s.user._id)).map((n) => n.type).sort()).toEqual(['submission_approved', 'submission_rejected']);
    expect((await listFor(a.user._id)).map((n) => n.type).sort()).toEqual(['submission_created', 'submission_resubmitted']);
  });
});
