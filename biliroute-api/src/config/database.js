const mongoose = require('mongoose');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Connects to MongoDB at startup, retrying with backoff instead of exiting on the first failure.
 *
 * Why: the server used to call process.exit(1) when MongoDB did not answer within 5 s. That happens right after the
 * PC boots (the MongoDB service is still starting) and when the machine is starved for memory (MongoDB's own status
 * checks stall for seconds, seen in mongod.log). Nodemon does not restart a crashed app, so the API stayed down.
 *
 * Waits 1 s, 2 s, 4 s … up to 30 s between attempts, and keeps trying (attempts = Infinity) unless told otherwise.
 * After the first connection, Mongoose reconnects by itself if MongoDB drops later. Requests made before the
 * connection is up wait in Mongoose's buffer.
 */
async function connectDB({
  uri = process.env.MONGO_URI,
  attempts = Infinity,
  firstDelayMs = 1000,
  maxDelayMs = 30000,
  serverSelectionTimeoutMS = 5000,
  log = console,
} = {}) {
  let delay = firstDelayMs;
  for (let attempt = 1; ; attempt++) {
    try {
      const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS, socketTimeoutMS: 45000 });
      log.log(`✅ MongoDB connected: ${conn.connection.host}${attempt > 1 ? ` (attempt ${attempt})` : ''}`);
      return conn;
    } catch (error) {
      if (attempt >= attempts) {
        log.error(`❌ MongoDB connection failed after ${attempt} attempt(s): ${error.message}`);
        throw error;
      }
      log.error(`⚠️ MongoDB connection attempt ${attempt} failed: ${error.message}. Retrying in ${Math.round(delay / 1000)} s…`);
      await sleep(delay);
      delay = Math.min(delay * 2, maxDelayMs);
    }
  }
}

module.exports = connectDB;
