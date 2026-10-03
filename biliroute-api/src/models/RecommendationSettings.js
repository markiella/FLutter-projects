const mongoose = require('mongoose');

const weightSchema = new mongoose.Schema({
  cost: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  time: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  transfers: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  scheduleAvailability: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
}, { _id: false });

const recommendationSettingsSchema = new mongoose.Schema({
  profileKey: {
    type: String,
    required: true,
    unique: true,
    enum: ['budget', 'fastest', 'fewer_transfers', 'recommended'],
  },
  profileLabel: { type: String, required: true },
  description: { type: String, default: '' },

  weights: {
    type: weightSchema,
    required: true,
    validate: {
      validator: function (w) {
        const total = w.cost + w.time + w.transfers + w.scheduleAvailability;
        return total === 100;
      },
      message: 'Recommendation weights must sum to exactly 100',
    },
  },

  isActive: { type: Boolean, default: true },
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

recommendationSettingsSchema.index({ profileKey: 1 }, { unique: true });
recommendationSettingsSchema.index({ isActive: 1 });

module.exports = mongoose.model('RecommendationSettings', recommendationSettingsSchema);
