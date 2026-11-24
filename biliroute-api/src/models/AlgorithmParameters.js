const mongoose = require('mongoose');

// Single-document settings for the Starting-Point Suggestion Algorithm (thesis Algorithm 1,
// Tables 4.6 and 4.7). Every value is admin-editable so the procedure stays the same while the
// numbers can change, as the paper requires. Defaults are the paper's values.
const positive = { type: Number, required: true, min: 0.1 };

// Texts the tourist sees with a suggestion. The admin can edit them (Recommendations → Algorithm parameters); these are
// only the starting values, used until the admin changes them.
const DEFAULT_TEXTS = {
  roadsideMessage:
    'You can also walk to the nearest point on the main highway (Biliran Circumferential Road) and wait for a passing bus, van, multicab, tricycle, or habal-habal going toward your destination.',
  roadsideTips: [
    'Wait on a well-lit part of the road, near houses or residences.',
    'Choose a fairly straight stretch where drivers can see you early.',
    'Avoid waiting on curves or narrow parts of the road.',
  ],
  estimateNote:
    'Travel times and fares are average estimates, not guarantees; they vary with traffic, weather, sea conditions, waiting time and negotiation.',
};

const speedsSchema = new mongoose.Schema({
  bus: { ...positive, default: 45 },
  van: { ...positive, default: 55 },
  multicab: { ...positive, default: 30 },
  tricycle: { ...positive, default: 25 },
  habalHabal: { ...positive, default: 40 },
  walking: { ...positive, default: 4.8 },
  sikadSikad: { ...positive, default: 10 },
  motorcycle: { ...positive, default: 40 },
}, { _id: false });

const osrmSchema = new mongoose.Schema({
  // FOSSGIS public servers by default (walking + driving both answer route/table requests).
  // Swap in a self-hosted OSRM here later without a code change.
  walkingBaseUrl: { type: String, default: 'https://routing.openstreetmap.de/routed-foot' },
  walkingProfile: { type: String, default: 'foot' },
  drivingBaseUrl: { type: String, default: 'https://routing.openstreetmap.de/routed-car' },
  drivingProfile: { type: String, default: 'driving' },
  timeoutMs: { type: Number, default: 5000, min: 500 },
}, { _id: false });

const algorithmParametersSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  // T — straight-line distance beyond which the suggestion carries the "far" warning (m)
  farThresholdM: { ...positive, default: 800 },
  // W — walking range: OSRM walking distances within it, driving beyond (m)
  walkingRangeM: { ...positive, default: 800 },
  // R — how far from the main road (m) a destination WITHOUT a spur leg still snaps to the road, with a
  // short walk from it. Beyond this it needs a spur drawn in the road network to be reachable.
  maxRoadConnectorM: { ...positive, default: 600 },
  // Waiting by the road (the paper's far-from-the-starting-point advice), on the Map tab. These are design
  // choices the paper does not give a value for, so they are settings, not constants, and need field validation.
  // A junction or starting point within this distance (m) of the spot where the tourist meets the road is where
  // they are told to wait (known to drivers), instead of the bare roadside spot.
  roadsidePlaceM: { ...positive, default: 150 },
  // Waiting by the road is preferred over going to the starting point only when it saves at least this much (m).
  roadsideDetourM: { ...positive, default: 500 },
  // Farther than this (m) from the main road there is no roadside option at all.
  maxRoadOffsetM: { ...positive, default: 1500 },
  // Farther than this (m) from every Biliran starting point or junction, the app shows the "Getting to Biliran" guide.
  outsideBiliranM: { ...positive, default: 15000 },
  // Commute on the Map tab: only the terminals, waiting sheds and ports within this distance (m) of the
  // tourist's live location are shown (the nearest one is always kept). Hidden in no-GPS mode: all show.
  mapStopRadiusM: { ...positive, default: 3000 },
  // Phase 4: compose boat trips from the network (port → sea leg → port → road) instead of using the stored
  // sea routes. OFF until the admin has reviewed the comparison report; switching it off restores the old answers.
  composeSeaTrips: { type: Boolean, default: false },
  // k — number of candidates refined with OSRM
  candidateCount: { type: Number, default: 5, min: 1, max: 25 },
  // A — maximum acceptable GPS accuracy (m)
  maxAccuracyM: { ...positive, default: 30 },
  // τ — maximum age of a GPS fix (seconds)
  maxFixAgeSeconds: { ...positive, default: 8 },
  // Minutes allowed for changing vehicles between two rides of a trip, and before boarding a boat.
  transferBufferMinutes: { type: Number, required: true, min: 0, default: 5 }, // 0 = no wait
  boatTransferBufferMinutes: { type: Number, required: true, min: 0, default: 10 },
  // The vehicle people take for a short ride inside one town (the connecting ride to a route's first boarding place).
  inTownRideMode: { type: String, enum: ['Tricycle', 'Multicab'], default: 'Tricycle' },
  // The advice shown when the suggested starting point is farther than T, and the note under every suggestion.
  roadsideMessage: { type: String, default: DEFAULT_TEXTS.roadsideMessage, trim: true, maxlength: 500 },
  roadsideTips: { type: [String], default: () => [...DEFAULT_TEXTS.roadsideTips] },
  estimateNote: { type: String, default: DEFAULT_TEXTS.estimateNote, trim: true, maxlength: 500 },
  speeds: { type: speedsSchema, default: () => ({}) },
  osrm: { type: osrmSchema, default: () => ({}) },
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

const AlgorithmParameters = mongoose.model('AlgorithmParameters', algorithmParametersSchema);
module.exports = AlgorithmParameters;
module.exports.DEFAULT_TEXTS = DEFAULT_TEXTS;
