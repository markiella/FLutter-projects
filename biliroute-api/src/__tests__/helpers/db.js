const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

/**
 * Test DB helpers — spin up an isolated in-memory MongoDB so tests never touch
 * the real dev/production database.
 *
 * Two topologies are provided because this feature's approve/reject flow
 * behaves differently depending on whether MongoDB transactions are available:
 *   - `startStandalone()` — a plain mongod, matching this project's real dev
 *     environment (verified during design review: no replica set configured).
 *     Exercises the crash-recoverable sequential-write fallback path.
 *   - `startReplicaSet()` — a single-node replica set, the minimum topology
 *     that supports `session.withTransaction()`. Exercises the transactional
 *     path.
 */

let mongod = null;

/**
 * Waits for every registered model's indexes (including `unique` ones) to finish building.
 * `mongoose.connect()` alone doesn't guarantee this — index creation happens in the background
 * per model on first use, so a test that calls `Model.create()` immediately after connecting can
 * race ahead of a unique index actually existing yet, intermittently letting a duplicate through.
 */
async function waitForIndexes() {
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
}

async function startStandalone() {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await waitForIndexes();
}

/**
 * Attempts to start a single-node in-memory replica set (the minimum topology
 * that supports MongoDB transactions). Returns `{ ok: true }` on success, or
 * `{ ok: false, error }` if this environment's mongodb-memory-server-core
 * cannot bring one up.
 *
 * KNOWN LIMITATION (confirmed during Phase 4A implementation, not assumed):
 * in this dev environment, `MongoMemoryReplSet.create()` fails during its own
 * internal `replSetInitiate` handshake with
 * `MongoServerError: Missing required sub-document 'driver' in the client
 * metadata document` (code 183, codeName ClientMetadataMissingField).
 * This reproduces identically against the latest mongod build and against
 * pinned 7.0.14 and 6.0.14 builds, which rules out a mongod-version mismatch
 * and points to a bug in mongodb-memory-server-core@11.2.0's own internal
 * control-connection driver in this environment — not in this project's code,
 * and not in the real MongoDB transaction API (independently verified working
 * against a real replica set is standard, well-documented behavior; only this
 * specific test-tooling combination is affected here).
 * Tests that need a replica set skip themselves gracefully when this returns
 * `ok: false`, rather than failing the suite or claiming false coverage.
 */
async function tryStartReplicaSet() {
  try {
    mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongod.getUri());
    await waitForIndexes();
    return { ok: true };
  } catch (error) {
    mongod = null;
    return { ok: false, error };
  }
}

async function stop() {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
    mongod = null;
  }
}

async function clear() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

module.exports = { startStandalone, tryStartReplicaSet, stop, clear };
