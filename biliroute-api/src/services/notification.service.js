const Notification = require('../models/Notification');
const User = require('../models/User');

/**
 * Notification core. Mirrors logAudit: it is called AFTER the underlying operation has succeeded
 * and it NEVER throws — a notification failure must not turn a successful operation into an error
 * response. Failures are not silent: each one is logged with the event type and cause, and counted
 * in `stats` (exposed for tests / diagnostics).
 */

const stats = { created: 0, duplicates: 0, failures: 0 };

const clip = (s, n) => {
  const str = String(s == null ? '' : s).trim();
  return str.length > n ? `${str.slice(0, n - 1)}…` : str;
};

const logFailure = (context, error) => {
  stats.failures += 1;
  console.error(`⚠️ [notification] ${context} failed: ${error && error.message ? error.message : error}`);
};

/**
 * Admin recipients. Mirrors the auth rules exactly: `protect` only blocks accountStatus === 'suspended'
 * (there is no other "inactive" flag), so admins qualify when role is admin and status is not suspended.
 * `$ne` (not `active`) also covers older admin documents created before accountStatus existed.
 */
const activeAdminIds = async (excludeUserId = null) => {
  const query = { role: 'admin', accountStatus: { $ne: 'suspended' } };
  if (excludeUserId) query._id = { $ne: excludeUserId };
  const admins = await User.find(query).select('_id').lean();
  return admins.map((a) => a._id);
};

/**
 * Idempotently creates one notification per recipient. The (recipientId, dedupeKey) unique index +
 * upsert with $setOnInsert means a retried / re-processed event cannot create a second copy.
 */
const notify = async ({ recipients, type, category, title, message, entityType = null, entityId = null, dedupeKey }) => {
  const results = { created: 0, duplicates: 0, failed: 0 };
  try {
    const ids = [...new Set((recipients || []).map(String))];
    for (const recipientId of ids) {
      try {
        const r = await Notification.updateOne(
          { recipientId, dedupeKey },
          {
            $setOnInsert: {
              recipientId,
              dedupeKey,
              type,
              category,
              title: clip(title, 140),
              message: clip(message, 600),
              entityType,
              entityId,
              readAt: null,
              createdAt: new Date(),
            },
          },
          { upsert: true }
        );
        if (r.upsertedCount > 0) { results.created += 1; stats.created += 1; }
        else { results.duplicates += 1; stats.duplicates += 1; }
      } catch (err) {
        // A concurrent identical insert races to E11000: that is a duplicate, not a failure.
        if (err && err.code === 11000) { results.duplicates += 1; stats.duplicates += 1; }
        else { results.failed += 1; logFailure(`${type} → recipient ${recipientId}`, err); }
      }
    }
  } catch (err) {
    results.failed += 1;
    logFailure(type, err);
  }
  return results;
};

/** Runs an event builder so that NOTHING inside it can propagate to the caller. */
const safely = async (context, fn) => {
  try {
    return await fn();
  } catch (err) {
    logFailure(context, err);
    return null;
  }
};

module.exports = { notify, activeAdminIds, safely, clip, stats };
