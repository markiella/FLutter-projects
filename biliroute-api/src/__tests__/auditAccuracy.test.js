const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const DestinationSubmission = require('../models/DestinationSubmission');
const AuditLog = require('../models/AuditLog');

const app = buildApp();

const proposal = (name) => ({
  name, category: 'Beach', location: { municipality: 'Naval' }, geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
});

describe('Audit log accuracy for the stakeholder workflow', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('approving a create for an UNASSIGNED submitter logs the approval (with submitter + reviewer) and the assignment', async () => {
    const admin = await createUser({ role: 'admin', fullName: 'Admin Reviewer' });
    const u = await createUser({ role: 'stakeholder', fullName: 'Sam Submitter' });
    const sub = await DestinationSubmission.create({ submissionType: 'create', submittedBy: u._id, proposedData: proposal('Audit Spot') });

    const res = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/approve`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`).send({ reviewNotes: 'fine' });
    expect(res.status).toBe(200);

    const approved = await AuditLog.findOne({ action: 'approved_destination_submission' });
    expect(String(approved.actorId)).toBe(String(admin._id));
    expect(approved.actorName).toBe('Admin Reviewer');
    expect(approved.previousValue.status).toBe('pending');
    expect(approved.newValue.status).toBe('approved');
    expect(String(approved.newValue.submittedBy.id)).toBe(String(u._id));
    expect(approved.newValue.submittedBy.name).toBe('Sam Submitter');
    expect(approved.newValue.reviewedBy.name).toBe('Admin Reviewer');
    expect(approved.newValue.reviewNotes).toBe('fine');

    const assigned = await AuditLog.find({ action: 'assigned_destination' });
    expect(assigned).toHaveLength(1);
    expect(String(assigned[0].entityId)).toBe(String(u._id));
    expect(assigned[0].entityType).toBe('user');
    expect(assigned[0].newValue.destinationName).toBe('Audit Spot');
  });

  test('approving a create for an ALREADY-ASSIGNED submitter does NOT log an assignment that never happened', async () => {
    const admin = await createUser({ role: 'admin' });
    const u = await createUser({ role: 'stakeholder' });
    const own = await createDestination();
    u.assignedDestinationId = own._id;
    await u.save();
    const sub = await DestinationSubmission.create({ submissionType: 'create', submittedBy: u._id, proposedData: proposal('Unassigned Result') });

    const res = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/approve`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`).send({});
    expect(res.status).toBe(200);

    expect(await AuditLog.countDocuments({ action: 'approved_destination_submission' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'assigned_destination' })).toBe(0); // previously logged anyway
  });

  test('a rejection records the submitter, reviewer, reason and the previous status', async () => {
    const admin = await createUser({ role: 'admin', fullName: 'Admin Two' });
    const u = await createUser({ role: 'stakeholder', fullName: 'Rita Rejected' });
    const sub = await DestinationSubmission.create({ submissionType: 'create', submittedBy: u._id, proposedData: proposal('R') });

    await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/reject`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`).send({ reviewNotes: 'Not eligible' });

    const row = await AuditLog.findOne({ action: 'rejected_destination_submission' });
    expect(row.previousValue.status).toBe('pending');
    expect(row.newValue.status).toBe('rejected');
    expect(row.newValue.reviewNotes).toBe('Not eligible');
    expect(String(row.newValue.submittedBy.id)).toBe(String(u._id));
    expect(row.newValue.submittedBy.name).toBe('Rita Rejected');
    expect(row.newValue.reviewedBy.name).toBe('Admin Two');
  });

  test('a resubmission records the previous rejected state (status, reason, reviewer, old proposal)', async () => {
    const admin = await createUser({ role: 'admin' });
    const u = await createUser({ role: 'stakeholder', fullName: 'Rex Resubmit' });
    const dest = await createDestination();
    u.assignedDestinationId = dest._id;
    await u.save();
    const sub = await DestinationSubmission.create({
      submissionType: 'edit', destinationId: dest._id, submittedBy: u._id,
      proposedData: { description: 'first try' }, status: 'rejected', reviewNotes: 'too vague',
      reviewedBy: admin._id, reviewedAt: new Date(),
    });

    const res = await request(app).post(`/api/v1/stakeholder/submissions/${sub._id}/resubmit`)
      .set('Authorization', `Bearer ${tokenFor(u)}`).send({ proposedData: { description: 'second try' } });
    expect(res.status).toBe(200);

    const row = await AuditLog.findOne({ action: 'submitted_destination_submission', entityLabel: 'Resubmission after rejection' });
    expect(row.actorName).toBe('Rex Resubmit');
    expect(row.previousValue.status).toBe('rejected');
    expect(row.previousValue.reviewNotes).toBe('too vague');
    expect(String(row.previousValue.reviewedBy)).toBe(String(admin._id));
    expect(row.previousValue.proposedData.description).toBe('first try');
    expect(row.newValue.status).toBe('pending');
    expect(row.newValue.proposedData.description).toBe('second try');
  });

  test('a failed approval writes no approval audit row; the successful retry writes exactly one', async () => {
    const admin = await createUser({ role: 'admin' });
    const u = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Before' });
    u.assignedDestinationId = dest._id;
    await u.save();
    const sub = await DestinationSubmission.create({ submissionType: 'edit', destinationId: dest._id, submittedBy: u._id, proposedData: { name: 'After' } });

    const orig = DestinationSubmission.findOneAndUpdate;
    let armed = true;
    jest.spyOn(DestinationSubmission, 'findOneAndUpdate').mockImplementation(function (f, update, ...rest) {
      if (armed && update && update.$set && update.$set.status === 'approved') { armed = false; return Promise.reject(new Error('boom')); }
      return orig.call(this, f, update, ...rest);
    });
    const A = tokenFor(admin);
    const first = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/approve`).set('Authorization', `Bearer ${A}`).send({});
    expect(first.status).toBe(500);
    expect(await AuditLog.countDocuments({ action: 'approved_destination_submission' })).toBe(0);
    jest.restoreAllMocks();

    const retry = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/approve`).set('Authorization', `Bearer ${A}`).send({});
    expect(retry.status).toBe(200);
    expect(await AuditLog.countDocuments({ action: 'approved_destination_submission' })).toBe(1);
  });
});
