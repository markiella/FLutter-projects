import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationTarget, timeAgo } from './notifications.ts';

const base = { type: 'x', category: 'submission' as const, entityType: null, entityId: null };

test('rejection → the correction form of that exact submission', () => {
  assert.equal(notificationTarget({ ...base, type: 'submission_rejected', entityType: 'destination_submission', entityId: 'abc123' }), '/submissions/abc123/resubmit');
});

test('other submission events → the submission in the history', () => {
  assert.equal(notificationTarget({ ...base, type: 'submission_approved', entityType: 'destination_submission', entityId: 'abc123' }), '/submissions?open=abc123');
});

test('assignment / destination events → My Destination; account events → Account', () => {
  assert.equal(notificationTarget({ type: 'destination_assigned', category: 'assignment', entityType: 'destination', entityId: 'd1' }), '/my-destination');
  assert.equal(notificationTarget({ type: 'destination_updated', category: 'destination', entityType: 'destination', entityId: 'd1' }), '/my-destination');
  assert.equal(notificationTarget({ type: 'destination_revoked', category: 'assignment', entityType: 'user', entityId: 'u1' }), '/my-destination');
  assert.equal(notificationTarget({ type: 'account_suspended', category: 'account', entityType: 'user', entityId: 'u1' }), '/account');
});

test('a rejected notification without an id, or an unknown shape, has no target rather than a broken link', () => {
  assert.equal(notificationTarget({ ...base, type: 'submission_rejected' }), null);
  assert.equal(notificationTarget(base), null);
});

test('ids are URL-encoded', () => {
  assert.equal(notificationTarget({ ...base, type: 'submission_approved', entityType: 'destination_submission', entityId: 'a/b?c' }), '/submissions?open=a%2Fb%3Fc');
});

test('timeAgo buckets', () => {
  const now = Date.parse('2026-09-20T12:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  assert.equal(timeAgo(ago(10_000), now), 'just now');
  assert.equal(timeAgo(ago(5 * 60_000), now), '5 min ago');
  assert.equal(timeAgo(ago(3 * 3_600_000), now), '3 h ago');
  assert.equal(timeAgo(ago(2 * 86_400_000), now), '2 d ago');
  assert.equal(timeAgo('not-a-date', now), '');
  assert.equal(timeAgo(new Date(now + 60_000).toISOString(), now), 'just now'); // clock skew never goes negative
});
