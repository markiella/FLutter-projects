const mongoose = require('mongoose');

const availabilitySchema = new mongoose.Schema({
  weatherDependent: { type: Boolean, default: false },
  minimumPassengers: { type: Number, default: 1 },
  maximumPassengers: { type: Number, default: null },
  advanceBookingRequired: { type: Boolean, default: false },
}, { _id: false });

const transportScheduleSchema = new mongoose.Schema({
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TransportProvider',
    required: true,
  },
  routeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Route',
    required: true,
  },
  // Which step in the route this schedule applies to
  routeStepSequence: { type: Number, required: true, min: 1 },

  transportMode: {
    type: String,
    required: true,
    enum: ['Jeepney', 'Multicab', 'Van', 'Habal-habal', 'Tricycle', 'Boat', 'Boat Charter', 'Ferry', 'Bus'],
  },

  // 24h time strings e.g. ["06:00", "08:00", "13:00"]
  departureTimes: { type: [String], default: [] },
  estimatedDurationMinutes: { type: Number, required: true, min: 1 },

  operatingDays: {
    type: [String],
    default: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  },

  isSeasonalOnly: { type: Boolean, default: false },
  // Array of month numbers [1–12] when isSeasonalOnly = true
  seasonalMonths: { type: [Number], default: null },

  isAvailable: { type: Boolean, default: true },
  availability: { type: availabilitySchema, default: () => ({}) },

  notes: { type: String, default: '' },

  effectiveFrom: { type: Date, default: Date.now },
  effectiveTo: { type: Date, default: null }, // null = indefinite
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

transportScheduleSchema.index({ providerId: 1 });
transportScheduleSchema.index({ routeId: 1 });
transportScheduleSchema.index({ routeId: 1, isAvailable: 1 });
transportScheduleSchema.index({ operatingDays: 1 });

module.exports = mongoose.model('TransportSchedule', transportScheduleSchema);
