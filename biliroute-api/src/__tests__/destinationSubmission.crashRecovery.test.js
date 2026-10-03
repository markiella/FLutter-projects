const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

const app = buildApp();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * These tests drive the REAL approve controller on a STANDALONE MongoDB (the
 * project's actual dev topology) and inject failures between its steps.
 * The standalone path is crash-RECOVERABLE, not atomic: these tests prove
 * that a failed/interrupted approval never reads as approved, never loses the
 * created destination's identity, and is completed idempotently by a retry.
 *
 * NOT covered here: a literal process kill (failures are injected as thrown
 * errors), and the replica-set transaction path (no replica set can start in
 * this environment).
 */

const createProposal = (name = 'Recovery Spot') => ({
  name, category: 'Beach', location: { municipality: 'Naval' },
  geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
});

async function admin() {
  return tokenFor(await createUser({ role: 'admin' }));
}
async function createSubmission(stakeholder, name) {
  return DestinationSubmission.create({
    submissionType: 'create', submittedBy: stakeholder._id, proposedData: createProposal(name),
  });
}
const approve = (token, id) =>
  request(app).patch(`/api/v1/admin/destination-submissions/${id}/approve`).set('Authorization', `Bearer ${token}`).send({});
const reject = (token, id) =>
  request(app).patch(`/api/v1/admin/destination-submissions/${id}/reject`).set('Authorization', `Bearer ${token}`).send({ reviewNotes: 'no' });

/** Make the FINALIZE step (the pending->approved flip) throw once. */
function failFinalizeOnce() {
  const orig = DestinationSubmission.findOneAndUpdate;
  let armed = true;
  const spy = jest.spyOn(DestinationSubmission, 'findOneAndUpdate').mockImplementation(function (filter, update, ...rest) {
    if (armed && update && update.$set && update.$set.status === 'approved') {
      armed = false;
      return Promise.reject(new Error('simulated failure before finalize'));
    }
    return orig.call(this, filter, update, ...rest);
  });
  return spy;
}

describe('Approval recovery on standalone MongoDB (crash-recoverable, NOT atomic)', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => {
    jest.restoreAllMocks();
    await db.clear();
  });

  test('create: failure after the destination was created leaves the submission PENDING with a failed claim; retry reuses the same destination', async () => {
    const A = await admin();
    const u = await createUser({ role: 'stakeholder' });
    const sub = await createSubmission(u);
    const spy = failFinalizeOnce();

    const first = await approve(A, sub._id);
    expect(first.status).toBe(500);
    spy.mockRestore();

    // Never reads as approved.
    let s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('pending');
    expect(s.approvalClaim).toBeDefined();
    expect(s.approvalClaim.failedAt).toBeTruthy();
    expect(s.approvalClaim.failureMessage).toMatch(/simulated failure/);
    // The durable association exists and the destination was created under THAT id.
    const claimedId = s.approvalClaim.destinationId;
    expect(claimedId).toBeTruthy();
    let dests = await Destination.find({ name: 'Recovery Spot' });
    expect(dests).toHaveLength(1);
    expect(String(dests[0]._id)).toBe(String(claimedId));
    expect(dests[0].publicationStatus).toBe('draft');

    // Retry completes the SAME operation — no second destination.
    const retry = await approve(A, sub._id);
    expect(retry.status).toBe(200);
    s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('approved');
    expect(s.approvalClaim).toBeUndefined();
    expect(String(s.destinationId)).toBe(String(claimedId));
    dests = await Destination.find({ name: 'Recovery Spot' });
    expect(dests).toHaveLength(1); // no orphan / duplicate
    expect((await User.findById(u._id)).assignedDestinationId.toString()).toBe(String(claimedId));

    // Audit reflects a single approval that resumed an interrupted attempt, and one assignment.
    const rows = await AuditLog.find({ entityId: sub._id, action: 'approved_destination_submission' });
    expect(rows).toHaveLength(1);
    expect(rows[0].newValue.resumedInterruptedApproval).toBe(true);
    expect(await AuditLog.countDocuments({ action: 'assigned_destination' })).toBe(1);
  });

  test('edit: failure after the content was applied keeps the claim; reject is blocked; retry completes idempotently', async () => {
    const A = await admin();
    const u = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Before' });
    u.assignedDestinationId = dest._id;
    await u.save();
    const sub = await DestinationSubmission.create({
      submissionType: 'edit', destinationId: dest._id, submittedBy: u._id, proposedData: { name: 'After' },
    });
    const spy = failFinalizeOnce();

    const first = await approve(A, sub._id);
    expect(first.status).toBe(500);
    spy.mockRestore();
    expect((await Destination.findById(dest._id)).name).toBe('After'); // content already applied
    let s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('pending');
    expect(s.approvalClaim.failedAt).toBeTruthy();

    // Rejecting now would leave applied content beside a "rejected" record: blocked.
    const rej = await reject(A, sub._id);
    expect(rej.status).toBe(400);
    expect(rej.body.message).toMatch(/in progress or was interrupted/);
    expect((await DestinationSubmission.findById(sub._id)).status).toBe('pending');

    const retry = await approve(A, sub._id);
    expect(retry.status).toBe(200);
    s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('approved');
    expect(s.approvalClaim).toBeUndefined();
    expect((await Destination.findById(dest._id)).name).toBe('After');
  });

  test('a failure BEFORE any write releases the claim cleanly, so the admin can still reject', async () => {
    const A = await admin();
    const u = await createUser({ role: 'stakeholder' });
    const dest = await createDestination();
    u.assignedDestinationId = dest._id;
    await u.save();
    const sub = await DestinationSubmission.create({
      submissionType: 'edit', destinationId: dest._id, submittedBy: u._id, proposedData: { name: 'X' },
    });
    await Destination.deleteOne({ _id: dest._id }); // target vanished -> nothing can be written

    const res = await approve(A, sub._id);
    expect(res.status).toBe(404);
    const s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('pending');
    expect(s.approvalClaim).toBeUndefined(); // released, not left dangling

    expect((await reject(A, sub._id)).status).toBe(200);
  });

  test('if the compensating claim update ALSO fails, the claim (with its destination id) survives and later becomes takeable', async () => {
    const A = await admin();
    const u = await createUser({ role: 'stakeholder' });
    const sub = await createSubmission(u, 'Double Failure Spot');
    const finalizeSpy = failFinalizeOnce();
    // Make the bookkeeping write (recordFailure) fail too.
    const origUpdateOne = DestinationSubmission.updateOne;
    const bookkeepingSpy = jest.spyOn(DestinationSubmission, 'updateOne').mockImplementation(() =>
      Promise.reject(new Error('simulated bookkeeping failure')));

    const first = await approve(A, sub._id);
    expect(first.status).toBe(500);
    finalizeSpy.mockRestore();
    bookkeepingSpy.mockRestore();
    expect(DestinationSubmission.updateOne).toBe(origUpdateOne);

    let s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('pending');           // still never "approved"
    expect(s.approvalClaim.failedAt).toBeFalsy(); // bookkeeping was lost...
    const claimedId = s.approvalClaim.destinationId;
    expect(await Destination.countDocuments({ name: 'Double Failure Spot' })).toBe(1); // ...but the destination exists under the claimed id

    // While the claim is fresh it counts as in-progress.
    expect((await approve(A, sub._id)).status).toBe(400);
    expect((await reject(A, sub._id)).status).toBe(400);

    // Once stale (TTL elapsed) it can be taken over, and the takeover REUSES the destination.
    await DestinationSubmission.updateOne({ _id: sub._id }, { $set: { 'approvalClaim.at': new Date(Date.now() - 10 * 60 * 1000) } });
    const retry = await approve(A, sub._id);
    expect(retry.status).toBe(200);
    s = await DestinationSubmission.findById(sub._id);
    expect(s.status).toBe('approved');
    expect(String(s.destinationId)).toBe(String(claimedId));
    expect(await Destination.countDocuments({ name: 'Double Failure Spot' })).toBe(1);
  });

  test('a fresh claim blocks a second approve and a reject (no double review)', async () => {
    const A = await admin();
    const u = await createUser({ role: 'stakeholder' });
    const sub = await createSubmission(u, 'Fresh Claim Spot');
    await DestinationSubmission.updateOne({ _id: sub._id }, {
      $set: { approvalClaim: { token: 'other-request', at: new Date(), destinationId: null } },
    });
    const a = await approve(A, sub._id);
    expect(a.status).toBe(400);
    expect(a.body.message).toMatch(/already in progress/);
    expect((await reject(A, sub._id)).status).toBe(400);
    expect(await Destination.countDocuments()).toBe(0); // no side effects for the blocked attempts
  });

  test('interleaved approvals of ONE create submission produce exactly one destination and no orphan', async () => {
    const A = await admin();
    const u = await createUser({ role: 'stakeholder' });
    const sub = await createSubmission(u, 'Interleave Spot');

    // Widen the race window: whichever request loses the claim is delayed in
    // its slug lookup until the winner has already created the destination.
    const realFindOne = Destination.findOne.bind(Destination);
    let slugLookups = 0;
    jest.spyOn(Destination, 'findOne').mockImplementation(function (filter, ...rest) {
      if (filter && filter.slug) {
        slugLookups += 1;
        if (slugLookups === 2) {
          const q = realFindOne(filter, ...rest);
          const realThen = q.then.bind(q);
          q.then = (res, rej) => sleep(300).then(() => realThen(res, rej));
          return q;
        }
      }
      return realFindOne(filter, ...rest);
    });
    const realCreate = Destination.create.bind(Destination);
    jest.spyOn(Destination, 'create').mockImplementation(async (...a) => { await sleep(100); return realCreate(...a); });

    const [r1, r2] = await Promise.all([approve(A, sub._id), approve(A, sub._id)]);
    jest.restoreAllMocks();

    expect([r1.status, r2.status].sort()).toEqual([200, 400]);
    const dests = await Destination.find({ name: 'Interleave Spot' });
    expect(dests).toHaveLength(1); // previously: an orphan `interleave-spot-2`
    const s = await DestinationSubmission.findById(sub._id);
    expect(String(s.destinationId)).toBe(String(dests[0]._id));
    expect(await AuditLog.countDocuments({ entityId: sub._id, action: 'approved_destination_submission' })).toBe(1);
  });

  test('two DIFFERENT create submissions with the same name approved concurrently both succeed with distinct slugs', async () => {
    const A = await admin();
    const u1 = await createUser({ role: 'stakeholder' });
    const u2 = await createUser({ role: 'stakeholder' });
    const s1 = await createSubmission(u1, 'Same Name Beach');
    const s2 = await createSubmission(u2, 'Same Name Beach');

    // Both pick the same free slug before either creates (forces the E11000 retry path).
    const realCreate = Destination.create.bind(Destination);
    jest.spyOn(Destination, 'create').mockImplementation(async (...a) => { await sleep(150); return realCreate(...a); });

    const [r1, r2] = await Promise.all([approve(A, s1._id), approve(A, s2._id)]);
    jest.restoreAllMocks();

    expect([r1.status, r2.status]).toEqual([200, 200]); // previously one got a generic 400 duplicate-slug error
    const dests = await Destination.find({ name: 'Same Name Beach' });
    expect(dests.map((d) => d.slug).sort()).toEqual(['same-name-beach', 'same-name-beach-2']);
    const a1 = await User.findById(u1._id);
    const a2 = await User.findById(u2._id);
    expect(String(a1.assignedDestinationId)).not.toBe(String(a2.assignedDestinationId));
    expect((await DestinationSubmission.find({ status: 'approved' })).length).toBe(2);
  });
});
