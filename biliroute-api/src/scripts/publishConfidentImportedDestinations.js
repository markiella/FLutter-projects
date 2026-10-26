const mongoose = require('mongoose');
const dotenv = require('dotenv');
dotenv.config();

const Destination = require('../models/Destination');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const notificationEvents = require('../services/notification.events');

/**
 * One-time bulk publish for the Tourism Office directory import (importTourismDirectory.js):
 * publishes every draft destination from that import EXCEPT the 14 flagged
 * "NEEDS MANUAL REVIEW" (uncertain Eat/Stay sub-category guessed from the name alone) — those
 * stay in draft until an admin confirms the category by hand. Mirrors exactly what
 * destination.controller.js#publishDestination does per-document (same field writes, same audit
 * log shape, same notification event), just run in bulk instead of one click at a time.
 *
 * Safe to re-run: only touches documents still in publicationStatus:'draft' with
 * verification.verificationNotes containing the import's SOURCE_NOTE and NOT "NEEDS MANUAL REVIEW".
 *
 * Run: node src/scripts/publishConfidentImportedDestinations.js
 */

const SOURCE_NOTE_MARKER = 'Imported from Biliran Tourism Office directory spreadsheet';
const FLAG_MARKER = 'NEEDS MANUAL REVIEW';

async function publishConfidentImportedDestinations() {
  const admin = await User.findOne({ role: 'admin' });
  if (!admin) throw new Error('No admin account found to attribute the audit log to.');

  const candidates = await Destination.find({
    publicationStatus: 'draft',
    'verification.verificationNotes': { $regex: SOURCE_NOTE_MARKER },
  });

  const published = [];
  const skippedFlagged = [];

  for (const destination of candidates) {
    if ((destination.verification?.verificationNotes || '').includes(FLAG_MARKER)) {
      skippedFlagged.push(destination.slug);
      continue;
    }

    destination.publicationStatus = 'published';
    destination.verificationStatus = 'published';
    await destination.save();

    await AuditLog.create({
      actorId: admin._id,
      actorName: admin.fullName || admin.email,
      action: 'published_destination',
      entityType: 'destination',
      entityId: destination._id,
      entityLabel: destination.name,
      newValue: { publicationStatus: 'published', verificationStatus: 'published' },
      ipAddress: 'script:publishConfidentImportedDestinations',
    });

    await notificationEvents.destinationChangedByAdmin('published', destination);

    published.push(destination.slug);
  }

  console.log(`Published: ${published.length}`);
  console.log(`Skipped (flagged for manual review): ${skippedFlagged.length}`, skippedFlagged);

  return { published, skippedFlagged };
}

async function connect() {
  await mongoose.connect(process.env.MONGO_URI);
}

if (require.main === module) {
  connect()
    .then(publishConfidentImportedDestinations)
    .then(() => mongoose.disconnect())
    .then(() => process.exit(0))
    .catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { publishConfidentImportedDestinations, connect };
