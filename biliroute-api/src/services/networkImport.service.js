const fs = require('fs');
const path = require('path');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const NetworkSettings = require('../models/NetworkSettings');

/**
 * Loads the GeoJSON kit's network (`points.geojson` + `legs.geojson`) into the road-network collections.
 * Idempotent: by default only parts that are missing are created, so admin edits made later are never
 * overwritten by running the import again; `overwrite` replaces existing parts with the kit's version.
 */

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'data', 'network');

const KIND_BY_PREFIX = { M: 'main', S: 'spur', T: 'trail', C: 'connector', B: 'sea' };

/** "30" → 30; "Negotiable" → negotiated; "300–350" → 300 with the range kept in the note. */
function parseFare(raw, fareNote) {
  const text = String(raw ?? '').trim();
  const negotiable = /negotiable/i.test(text);
  const numbers = text.match(/\d+(?:\.\d+)?/g) || [];
  const notes = [];
  if (numbers.length > 1) notes.push(`Range ₱${text}`);
  if (fareNote) notes.push(String(fareNote));
  return {
    amount: negotiable || numbers.length === 0 ? null : Number(numbers[0]),
    negotiable,
    note: notes.join('; '),
  };
}

/** "9–17" → 9..17; "1" → 1..1; "<1" → 0..1; "40 (estimate)" → 40..40. */
function parseTravelTime(raw) {
  const text = String(raw ?? '').trim();
  const numbers = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (text.startsWith('<')) return { minMin: 0, maxMin: numbers[0] ?? 1 };
  if (numbers.length === 0) return { minMin: 0, maxMin: 0 };
  return { minMin: numbers[0], maxMin: numbers.length > 1 ? numbers[1] : numbers[0] };
}

const asList = (value) => (Array.isArray(value) ? value : []);

/** A kit leg feature → a NetworkLeg document (plain object). */
function legToDoc(feature) {
  const p = feature.properties || {};
  const kind = KIND_BY_PREFIX[String(p.legId || '')[0]];
  if (!kind) throw new Error(`Cannot tell the kind of leg "${p.legId}" (expected an id starting with M, S, T, C or B)`);
  const notes = [p.note, p.schedule && p.schedule.note].filter(Boolean);
  return {
    legId: p.legId,
    kind,
    fromName: p.from,
    toName: p.to,
    mode: p.transportMode || '',
    modes: asList(p.modes),
    geometry: { type: 'LineString', coordinates: feature.geometry.coordinates },
    fare: parseFare(p.fare, p.fareNote),
    travelTime: parseTravelTime(p.travelTimeMin),
    constraint: p.constraint || null,
    needsReview: p.needsReview === true,
    bidirectional: p.bidirectional !== false,
    note: notes.join(' — '),
    source: p.source || '',
  };
}

/** A kit junction / boat landing / trailhead feature → a NetworkJunction document. */
function junctionToDoc(feature) {
  const p = feature.properties || {};
  return {
    junctionId: p.id,
    name: p.name,
    kind: p.kind,
    municipality: p.municipality || '',
    barangay: p.barangay || '',
    serves: typeof p.serves === 'string' && p.serves.trim() ? p.serves.split(',').map((s) => s.trim()).filter(Boolean) : [],
    location: { type: 'Point', coordinates: feature.geometry.coordinates },
  };
}

const JUNCTION_KINDS = new Set(NetworkJunction.KINDS);

/** The kit files shipped in `data/network/` (or another directory), parsed. */
function readKitFiles(dir = DEFAULT_DIR) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  return { points: read('points.geojson'), legs: read('legs.geojson') };
}

/**
 * Upserts the kit's legs and junctions. `points` and `legs` are GeoJSON FeatureCollections (the kit's
 * `points.geojson` / `legs.geojson`). Returns what was created / updated / left alone.
 */
async function importNetwork({ points, legs, overwrite = false, actorId = null } = {}) {
  const summary = {
    legs: { created: 0, updated: 0, skipped: 0 },
    junctions: { created: 0, updated: 0, skipped: 0 },
  };

  for (const feature of legs.features || []) {
    const doc = legToDoc(feature);
    const existing = await NetworkLeg.findOne({ legId: doc.legId });
    if (existing && !overwrite) {
      summary.legs.skipped += 1;
      continue;
    }
    const target = existing || new NetworkLeg();
    target.set({ ...doc, lastModifiedBy: actorId });
    await target.save(); // runs validation and recomputes the distance from the geometry
    summary.legs[existing ? 'updated' : 'created'] += 1;
  }

  for (const feature of (points.features || []).filter((f) => JUNCTION_KINDS.has(f.properties && f.properties.kind))) {
    const doc = junctionToDoc(feature);
    const existing = await NetworkJunction.findOne({ junctionId: doc.junctionId });
    if (existing && !overwrite) {
      summary.junctions.skipped += 1;
      continue;
    }
    const target = existing || new NetworkJunction();
    target.set({ ...doc, lastModifiedBy: actorId });
    await target.save();
    summary.junctions[existing ? 'updated' : 'created'] += 1;
  }

  const changed = summary.legs.created + summary.legs.updated + summary.junctions.created + summary.junctions.updated;
  summary.version = changed > 0 ? await NetworkSettings.bump() : await NetworkSettings.current();
  return summary;
}

module.exports = { importNetwork, readKitFiles, legToDoc, junctionToDoc, parseFare, parseTravelTime, DEFAULT_DIR };
