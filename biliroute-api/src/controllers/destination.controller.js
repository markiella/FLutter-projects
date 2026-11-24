const Destination = require('../models/Destination');
const { validLinkIds, setLinks, unlinkDeleted } = require('../services/listingLinks.service');
const User = require('../models/User');
const { logAudit } = require('../services/audit.service');
const { seaCrossingFor } = require('../services/seaCrossing.service');
const notificationEvents = require('../services/notification.events');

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
 * F11 (Personal Transportation): does the tourist need a boat to reach this destination, and which boat legs?
 * A boat is needed only when the tourist and the destination are on different islands (src/services/seaCrossing.service.js).
 * Query: lat & lng (the tourist's position) or startingPointId; neither = the destination is off the mainland.
 * Returns { requiresSeaCrossing, needsBoat, touristIsland, destinationIsland, portName, legs }.
 */
exports.getSeaCrossingInfo = async (req, res, next) => {
  try {
    // Origin: the tourist's position (lat/lng) or a chosen starting point. Without either, the tourist's island is
    // unknown and only the destination's island decides (no GPS never means a guessed island).
    const { lat, lng, startingPointId } = req.query;
    const data = await seaCrossingFor(req.params.id, { lat, lng, startingPointId });
    if (!data) return res.status(404).json({ success: false, message: 'Destination not found' });
    res.status(200).json({ success: true, data });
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

    // "Same place as…" is set after the listing exists, both ways (listingLinks.service).
    const links = destinationData.relatedListingIds;
    delete destinationData.relatedListingIds;
    const destination = await Destination.create(destinationData);
    if (links !== undefined) {
      try {
        await setLinks(destination._id, await validLinkIds(destination._id, links));
      } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ success: false, message: e.message });
        throw e;
      }
      destination.relatedListingIds = (await Destination.findById(destination._id).select('relatedListingIds').lean()).relatedListingIds;
    }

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

    // "Same place as…" links are kept both ways (listingLinks.service), not written as given.
    const { relatedListingIds: links, ...changes } = req.body || {};
    let linkIds = null;
    if (links !== undefined) {
      try {
        linkIds = await validLinkIds(id, links);
      } catch (e) {
        if (e.statusCode === 400) return res.status(400).json({ success: false, message: e.message });
        throw e;
      }
    }
    let updatedDestination = await Destination.findByIdAndUpdate(id, changes, {
      new: true,
      runValidators: true,
    });
    if (linkIds) {
      await setLinks(id, linkIds);
      updatedDestination = await Destination.findById(id);
    }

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
    await unlinkDeleted(destination._id);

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
