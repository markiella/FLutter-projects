# Stakeholder approval — failure modes, recovery, and known limitations

Audience: developers and Tourism Office administrators operating the stakeholder
destination-approval workflow (Phase 4A). Collection names below are the Mongoose
defaults (`destinationsubmissions`, `destinations`, `users`, `auditlogs`).

## 1. What "atomic" does and does not mean here

| MongoDB topology | Approve behaviour | Guarantee |
|---|---|---|
| Replica set / Atlas | claim + content write + auto-assign + final flip run in **one `session.withTransaction()`** | All-or-nothing. Any failure aborts everything, including the claim. |
| **Standalone `mongod` (this project's dev database)** | The same steps run **sequentially, without a transaction** | **Crash-recoverable, NOT atomic.** A process death or error between steps can leave partial state, which is recorded on the submission and resumed by the next Approve. |

Standalone MongoDB rejects transactions with `code 20 (IllegalOperation)`; the controller
detects exactly that code and falls back. Verified against the real dev database.

**Not verified:** the transactional path has no automated test — an in-memory replica set
cannot start in this development environment (`mongodb-memory-server` fails with
`ClientMetadataMissingField`, reproduced on three mongod versions). It uses the standard
Mongoose session API but has not been executed by the test suite. A literal process-kill test
has not been performed; failures between steps are *injected* as thrown errors.

## 2. The approve protocol (standalone path)

1. **Claim** — conditional `findOneAndUpdate` on `{status:'pending', no active claim}`. Exactly one
   request wins. `status` stays `pending`. For a *create*, the claim pre-allocates the new
   destination's `_id` (`approvalClaim.destinationId`).
2. **Effects** — edit: dot-path `$set` of only the proposed fields; create: the destination is
   created **with the pre-allocated `_id`** (draft), then the submitter is auto-assigned by a
   conditional update.
3. **Finalize** — conditional flip `pending → approved` keyed on the claim token; clears the claim.

A submission only ever reads `approved` after every side effect succeeded.

`approvalClaim` fields: `token` (never returned by the API), `by`, `at`, `destinationId`,
`failedAt`, `failureMessage`.

## 3. States you can observe and what to do

| Observed state | Meaning | Action |
|---|---|---|
| `pending`, no `approvalClaim` | Normal, or a failure that provably wrote nothing (claim released). | Approve or Reject normally. |
| `pending` + `approvalClaim.failedAt` set | A step failed after work may have been done. Claim **kept** so the destination id / applied edit is not forgotten. | **Click Approve again** (Admin Web shows "Resume approval"). It reuses the same destination and completes. |
| `pending` + `approvalClaim` **without** `failedAt`, `at` < 2 min old | Another approval is running. | Wait. Approve/Reject return a 400 "in progress". |
| `pending` + `approvalClaim` **without** `failedAt`, `at` ≥ 2 min old (`APPROVAL_CLAIM_TTL_MS`) | Abandoned (process died, or even the failure bookkeeping write failed). | **Click Approve again** — the claim is taken over and resumed. |
| `approved` | Completed. | — |

**Reject is deliberately blocked whenever a claim exists.** A claim means side effects may already
be applied (an edit written, a draft created). Rejecting would leave that content beside a
"rejected" record. Finish the approval instead.

### Create retry behaviour
A retry **never creates a second destination**. The claim's `destinationId` is the durable
association: the retry looks the destination up by that `_id` and reuses it. Ownership is never
inferred from slug similarity. If two different submissions choose the same name, the slug is
retried with the next suffix (`name`, `name-2`, …, bounded at 10 attempts) on a duplicate-key error.

### Edit retry behaviour
Re-applying the same dot-path `$set` is idempotent; the retry produces the same end state.

## 4. Detection queries (mongosh, read-only)

Interrupted or in-flight approvals:
```js
db.destinationsubmissions.find(
  { status: 'pending', approvalClaim: { $exists: true } },
  { submissionType: 1, destinationId: 1, 'approvalClaim.at': 1, 'approvalClaim.failedAt': 1,
    'approvalClaim.failureMessage': 1, 'approvalClaim.destinationId': 1 })
```

Claims that already created a draft destination (should be resumed, not rejected):
```js
db.destinationsubmissions.aggregate([
  { $match: { status: 'pending', 'approvalClaim.destinationId': { $ne: null } } },
  { $lookup: { from: 'destinations', localField: 'approvalClaim.destinationId', foreignField: '_id', as: 'dest' } },
  { $project: { submissionType: 1, 'approvalClaim.at': 1, destinationExists: { $gt: [{ $size: '$dest' }, 0] },
                destinationStatus: { $arrayElemAt: ['$dest.publicationStatus', 0] } } }
])
```

Approved *create* submissions whose submitter does not hold the created destination
(expected only when they already had a different destination at approval time):
```js
db.destinationsubmissions.aggregate([
  { $match: { status: 'approved', submissionType: 'create' } },
  { $lookup: { from: 'users', localField: 'submittedBy', foreignField: '_id', as: 'u' } },
  { $match: { $expr: { $ne: [{ $arrayElemAt: ['$u.assignedDestinationId', 0] }, '$destinationId'] } } },
  { $project: { destinationId: 1, submittedBy: 1 } }
])
```

Stakeholders pointing at a destination that no longer exists (should not occur after deletes
clear assignments; may exist in legacy data):
```js
db.users.aggregate([
  { $match: { role: 'stakeholder', assignedDestinationId: { $ne: null } } },
  { $lookup: { from: 'destinations', localField: 'assignedDestinationId', foreignField: '_id', as: 'd' } },
  { $match: { d: { $size: 0 } } },
  { $project: { fullName: 1, assignedDestinationId: 1 } }
])
```
The Admin Web shows these as "Destination no longer exists" and offers **Revoke**.

## 5. Manual recovery when Approve keeps failing (last resort)

Only if repeated Approve attempts keep failing for a reason that cannot be fixed (e.g. the
target destination was deleted and the submission should simply be discarded):

1. Run the "in-flight" query above; note `approvalClaim.destinationId`.
2. **Edit submission whose destination was deleted:** nothing to undo. Clear the claim, then reject:
   `db.destinationsubmissions.updateOne({ _id: ObjectId('…') }, { $unset: { approvalClaim: 1 } })`
   then use **Reject** in the Admin Web with a reason.
3. **Create submission with a created draft:** confirm the draft (`approvalClaim.destinationId`)
   is `draft`, unpublished and not needed. Delete it from the Admin Web *Destinations* page
   (this also clears any stakeholder assignment), then clear the claim as above and Reject.
4. Record what you did; the audit log will not capture manual database edits.

Never clear a claim while a request may still be running (wait past the 2-minute TTL first).

## 6. Deleting a destination

`DELETE /destinations/:id` now clears `assignedDestinationId` for any stakeholder holding it
(audited as `revoked_destination_assignment`). **Pending submissions for the deleted destination
are left pending** — Approve returns 404/409 and the admin rejects them explicitly.

## 7. Known limitations and open decisions

- **Public data can change before bookkeeping completes.** On the standalone path an *edit* is
  applied to the destination before the submission flips to `approved`. If finalize fails, the
  content is already live (for a published destination) while the submission still reads `pending`
  with a failed claim. Completing the approval (or the transactional path) resolves it.
- **Stale-content protection is NOT implemented (open decision).** If an admin edits a destination
  directly between a stakeholder's submission and its approval, approval overwrites the admin's
  change to the fields the stakeholder proposed (last write wins). Options for the Tourism Office:
  record `baseUpdatedAt` on each submission and require explicit confirmation when it differs, or
  accept last-write-wins. Not silently introduced — needs a decision.
- **OTP rate limiting is NOT implemented.** There is no rate limiting on any endpoint, including
  `POST /auth/reset-password`. A 6-digit OTP valid for 10 minutes can be guessed by brute force.
  This predates Phase 4A but now protects admin-created stakeholder accounts. Adding
  `express-rate-limit` (or similar) is recommended and requires approval (new dependency).
- **OTPs are printed to the server console** (`auth.controller.js` and `email.service.js`), as for
  every account in this system. Anyone with log access can read a live OTP. Treat server logs as
  sensitive; do not ship them to shared log aggregation unredacted.
- Passwords are never generated for, sent to, or logged for stakeholders: the account is created
  with an unusable random hash and the stakeholder sets their own password via the OTP flow.
- `AuditLog` rows are written *after* the operation; a crash between the operation and its audit
  write loses that audit row (logging is best-effort by design of `logAudit`).
