const TransportProvider = require('../models/TransportProvider');
const { logAudit } = require('../services/audit.service');

// Strips `contactNumber` from a provider doc on any public-facing response unless the provider
// recorded consent to have it shared — the one place this used to be skipped (this endpoint) let
// every provider's real phone number leak regardless of `contactConsent`.
function toPublicProvider(doc) {
  const obj = doc.toObject();
  if (!obj.contactConsent) obj.contactNumber = null;
  return obj;
}

// Tourist endpoint: only verified providers returned
exports.getVerifiedProviders = async (req, res, next) => {
  try {
    const { type } = req.query;
    const query = { verificationStatus: 'verified', isActive: true };
    if (type) query.type = type;

    const providers = await TransportProvider.find(query).sort({ rating: -1, name: 1 });

    res.status(200).json({
      success: true,
      count: providers.length,
      data: providers.map(toPublicProvider),
    });
  } catch (error) {
    next(error);
  }
};

exports.getProviderById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const provider = await TransportProvider.findById(id);

    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    res.status(200).json({
      success: true,
      data: toPublicProvider(provider),
    });
  } catch (error) {
    next(error);
  }
};

// Admin endpoint: all providers including unverified
exports.getAllProvidersAdmin = async (req, res, next) => {
  try {
    const { status, type } = req.query;
    const query = {};
    if (status) query.verificationStatus = status;
    if (type) query.type = type;

    const providers = await TransportProvider.find(query).sort({ updatedAt: -1 });

    res.status(200).json({
      success: true,
      count: providers.length,
      data: providers,
    });
  } catch (error) {
    next(error);
  }
};

exports.createProvider = async (req, res, next) => {
  try {
    const providerData = { ...req.body, addedBy: req.userId };
    const provider = await TransportProvider.create(providerData);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_provider',
      entityType: 'provider',
      entityId: provider._id,
      entityLabel: provider.name,
      newValue: provider.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Transport provider created successfully',
      data: provider,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateProvider = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prevProvider = await TransportProvider.findById(id);

    if (!prevProvider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    const updatedProvider = await TransportProvider.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'edited_provider',
      entityType: 'provider',
      entityId: updatedProvider._id,
      entityLabel: updatedProvider.name,
      previousValue: prevProvider.toObject(),
      newValue: updatedProvider.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Transport provider updated successfully',
      data: updatedProvider,
    });
  } catch (error) {
    next(error);
  }
};

exports.verifyProvider = async (req, res, next) => {
  try {
    const { id } = req.params;
    const provider = await TransportProvider.findById(id);

    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    provider.verificationStatus = 'verified';
    await provider.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'verified_provider',
      entityType: 'provider',
      entityId: provider._id,
      entityLabel: provider.name,
      newValue: { verificationStatus: 'verified' },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: `Transport provider '${provider.name}' verified successfully`,
      data: provider,
    });
  } catch (error) {
    next(error);
  }
};
