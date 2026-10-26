const Destination = require('../models/Destination');
const Route = require('../models/Route');
const User = require('../models/User');
const { logAudit } = require('../services/audit.service');
const notificationEvents = require('../services/notification.events');
// Registers the TransportProvider/TransportSchedule schemas with Mongoose so
// `.populate('steps.providerId')`/`.populate('steps.scheduleId')` below can resolve them —
// Mongoose needs a model required somewhere before populate can use its ref, and nothing else
// in this controller's own module graph happens to load them.
require('../models/TransportProvider');
require('../models/TransportSchedule');

const SEA_MODES = ['Boat', 'Boat Charter', 'Ferry'];

// ─── Public / Tourist Endpoints ─────────────────────────────────────────────

exports.getPublishedDestinations = async (req, res, next) => {
  try {
    const { category, search, listingType } = req.query;
    // Defaults to 'Go' when not supplied — existing callers (the tourist app's Home screen) never
    // send this param, and must keep seeing only tourist attractions, not Eat/Stay listings mixed in,
    // once those exist and get published.
    const query = { publicationStatus: 'published', listingType: listingType || 'Go' };

    if (category) {
      query.category = new RegExp(`^${category}$`, 'i');
    }
    if (search) {
      query.$or = [
        { name: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') },
        { 'location.municipality': new RegExp(search, 'i') },
      ];
    }

    const destinations = await Destination.find(query).sort({ rating: -1, name: 1 });

    res.status(200).json({
      success: true,
      count: destinations.length,
      data: destinations,
    });
  } catch (error) {
    next(error);
  }
};

exports.getDestinationBySlug = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const destination = await Destination.findOne({
      slug: slug.toLowerCase(),
      publicationStatus: 'published',
    });

    if (!destination) {
      return res.status(404).json({
        success: false,
        message: `Published destination with slug '${slug}' not found`,
      });
    }

    res.status(200).json({
      success: true,
      data: destination,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * F11 (Personal Transportation): "the app automatically checks whether the destination needs a
 * sea crossing." There is no dedicated port/sea-crossing entity in the schema — this detects it
 * from the real data that DOES exist: any active, available Commute `Route` to this destination
 * that has a boat leg. When one exists, its boat step(s) are the only real source of boat
 * fare/schedule/provider info, so they're surfaced here even though Personal mode otherwise has
 * nothing to do with Commute routes or their ranking.
 *
 * Returns `{ requiresSeaCrossing: false }` (not a 404) when nothing qualifies — a land-reachable
 * destination is a valid, expected answer.
 */
exports.getSeaCrossingInfo = async (req, res, next) => {
  try {
    const { id } = req.params;
    const route = await Route.findOne({
      destinationId: id,
      isActive: true,
      isAvailable: true,
      hasSeaTravel: true,
    })
      .sort({ totalDurationMinutes: 1 })
      .populate('steps.providerId')
      .populate('steps.scheduleId');

    if (!route) {
      return res.status(200).json({ success: true, data: { requiresSeaCrossing: false } });
    }

    const seaSteps = route.steps.filter((s) => SEA_MODES.includes(s.transportMode));
    if (seaSteps.length === 0) {
      return res.status(200).json({ success: true, data: { requiresSeaCrossing: false } });
    }

    const legs = seaSteps.map((s) => {
      const provider = s.providerId;
      const schedule = s.scheduleId;
      return {
        fromName: s.fromName,
        toName: s.toName,
        transportMode: s.transportMode,
        farePHP: s.farePHP,
        fareIsNegotiable: s.fareIsNegotiable,
        durationMinutes: s.durationMinutes,
        providerName: s.providerName,
        providerVerified: provider ? provider.verificationStatus === 'verified' : false,
        providerContactNumber: provider && provider.contactConsent ? provider.contactNumber : null,
        scheduleDepartureTimes: schedule ? schedule.departureTimes : null,
        scheduleOperatingDays: schedule ? schedule.operatingDays : null,
      };
    });

    res.status(200).json({
      success: true,
      data: { requiresSeaCrossing: true, portName: seaSteps[0].fromName, legs },
    });
  } catch (error) {
    next(error);
  }
};

exports.getNearbyDestinations = async (req, res, next) => {
  try {
    const { lng, lat, maxDistanceMeters = 50000 } = req.query;

    if (!lng || !lat) {
      return res.status(400).json({
        success: false,
        message: 'Please provide longitude (lng) and latitude (lat) parameters',
      });
    }

    const longitude = parseFloat(lng);
    const latitude = parseFloat(lat);

    const destinations = await Destination.find({
      publicationStatus: 'published',
      geoJson: {
        $nearSphere: {
          $geometry: {
            type: 'Point',
            // MUST be [longitude, latitude]
            coordinates: [longitude, latitude],
          },
          $maxDistance: parseInt(maxDistanceMeters),
        },
      },
    });

    res.status(200).json({
      success: true,
      count: destinations.length,
      data: destinations,
    });
  } catch (error) {
    next(error);
  }
};

exports.getDestinationsByCategory = async (req, res, next) => {
  try {
    const { category } = req.params;
    const { listingType } = req.query;
    const query = {
      category: new RegExp(`^${category}$`, 'i'),
      publicationStatus: 'published',
    };
    if (listingType) query.listingType = listingType;
    const destinations = await Destination.find(query).sort({ name: 1 });

    res.status(200).json({
      success: true,
      count: destinations.length,
      data: destinations,
    });
  } catch (error) {
    next(error);
  }
};

// ─── Admin Endpoints ─────────────────────────────────────────────────────────

exports.getAllDestinationsAdmin = async (req, res, next) => {
  try {
    const { status, verification, listingType } = req.query;
    const query = {};

    if (status) query.publicationStatus = status;
    if (verification) query.verificationStatus = verification;
    if (listingType) query.listingType = listingType;

    const destinations = await Destination.find(query).sort({ updatedAt: -1 });

    res.status(200).json({
      success: true,
      count: destinations.length,
      data: destinations,
    });
  } catch (error) {
    next(error);
  }
};

exports.createDestination = async (req, res, next) => {
  try {
    const destinationData = req.body;

    // GeoJSON validation check
    if (destinationData.geoJson && destinationData.geoJson.coordinates) {
      const [lng, lat] = destinationData.geoJson.coordinates;
      if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
        return res.status(400).json({
          success: false,
          message: 'Invalid GeoJSON coordinates. Must be [longitude, latitude] within valid bounds.',
        });
      }
    }

    const destination = await Destination.create(destinationData);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_destination',
      entityType: 'destination',
      entityId: destination._id,
      entityLabel: destination.name,
      newValue: destination.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Destination created successfully',
      data: destination,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prevDestination = await Destination.findById(id);

    if (!prevDestination) {
      return res.status(404).json({ success: false, message: 'Destination not found' });
    }

    const updatedDestination = await Destination.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'edited_destination',
      entityType: 'destination',
      entityId: updatedDestination._id,
      entityLabel: updatedDestination.name,
      previousValue: prevDestination.toObject(),
      newValue: updatedDestination.toObject(),
      ipAddress: req.ip,
    });

    await notificationEvents.destinationChangedByAdmin('updated', updatedDestination);

    res.status(200).json({
      success: true,
      message: 'Destination updated successfully',
      data: updatedDestination,
    });
  } catch (error) {
    next(error);
  }
};

exports.publishDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const destination = await Destination.findById(id);

    if (!destination) {
      return res.status(404).json({ success: false, message: 'Destination not found' });
    }

    destination.publicationStatus = 'published';
    destination.verificationStatus = 'published';
    await destination.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'published_destination',
      entityType: 'destination',
      entityId: destination._id,
      entityLabel: destination.name,
      newValue: { publicationStatus: 'published', verificationStatus: 'published' },
      ipAddress: req.ip,
    });

    await notificationEvents.destinationChangedByAdmin('published', destination);

    res.status(200).json({
      success: true,
      message: `Destination '${destination.name}' published successfully`,
      data: destination,
    });
  } catch (error) {
    next(error);
  }
};

exports.archiveDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const destination = await Destination.findById(id);

    if (!destination) {
      return res.status(404).json({ success: false, message: 'Destination not found' });
    }

    destination.publicationStatus = 'archived';
    destination.verificationStatus = 'archived';
    await destination.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'archived_destination',
      entityType: 'destination',
      entityId: destination._id,
      entityLabel: destination.name,
      newValue: { publicationStatus: 'archived', verificationStatus: 'archived' },
      ipAddress: req.ip,
    });

    await notificationEvents.destinationChangedByAdmin('archived', destination);

    res.status(200).json({
      success: true,
      message: `Destination '${destination.name}' archived successfully`,
      data: destination,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const destination = await Destination.findByIdAndDelete(id);

    if (!destination) {
      return res.status(404).json({ success: false, message: 'Destination not found' });
    }

    // A stakeholder must never be left pointing at a destination that no
    // longer exists (they could neither manage it nor propose a new one).
    // Pending submissions for it are intentionally left pending: approving one
    // returns 404 and the admin rejects it explicitly.
    const affected = await User.find({ assignedDestinationId: id }).select('_id fullName');
    if (affected.length > 0) {
      await User.updateMany({ assignedDestinationId: id }, { $set: { assignedDestinationId: null } });
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deleted_destination',
      entityType: 'destination',
      entityId: destination._id,
      entityLabel: destination.name,
      previousValue: destination.toObject(),
      newValue: { deleted: true, clearedStakeholderAssignments: affected.map((u) => String(u._id)) },
      ipAddress: req.ip,
    });

    for (const u of affected) {
      await logAudit({
        actorId: req.userId,
        actorName: req.user.fullName,
        action: 'revoked_destination_assignment',
        entityType: 'user',
        entityId: u._id,
        entityLabel: u.fullName,
        previousValue: { assignedDestinationId: destination._id, destinationName: destination.name },
        newValue: { assignedDestinationId: null, reason: 'assigned destination was deleted' },
        ipAddress: req.ip,
      });
    }

    await notificationEvents.destinationDeleted(destination, affected);

    res.status(200).json({
      success: true,
      message: `Destination '${destination.name}' deleted successfully`,
      clearedStakeholderAssignments: affected.length,
    });
  } catch (error) {
    next(error);
  }
};
