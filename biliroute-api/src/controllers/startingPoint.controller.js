const StartingPoint = require('../models/StartingPoint');
const { logAudit } = require('../services/audit.service');
const { findNearestStartingPoint, findReachableStartingPoints, findNearestCandidates } = require('../services/startingPoint.service');

// ─── Public endpoints ────────────────────────────────────────────────────────

exports.getActiveStartingPoints = async (req, res, next) => {
  try {
    const points = await StartingPoint.find({ status: 'active' }).sort({ municipality: 1 });
    res.status(200).json({ success: true, count: points.length, data: points });
  } catch (error) {
    next(error);
  }
};

/**
 * Resolves a live (lat, lng) to the nearest active starting point. Returns `data: null` (not a 404)
 * when nothing qualifies — "no starting point nearby" is a valid, expected answer, not an error.
 * An optional `destinationId` query param narrows candidates to starting points that actually have
 * a published route to that destination — see `findNearestStartingPoint`'s doc comment.
 */
exports.getNearestStartingPoint = async (req, res, next) => {
  try {
    const { lat, lng, maxDistanceKm, destinationId } = req.query;

    if (lat === undefined || lng === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Please provide lat and lng query parameters',
      });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return res.status(400).json({ success: false, message: 'lat and lng must be numeric' });
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ success: false, message: 'lat/lng out of valid range' });
    }

    const cutoff = maxDistanceKm !== undefined ? parseFloat(maxDistanceKm) : undefined;
    const result = await findNearestStartingPoint(
      latitude,
      longitude,
      Number.isFinite(cutoff) ? cutoff : undefined,
      destinationId || null
    );

    if (!result) {
      // `data` is always an object here (never bare null) — some API clients treat a null `data` as
      // "fall back to the whole envelope," which would leak `success`/`message` into the caller's
      // parsed result. `{ point: null }` keeps the contract unambiguous either way.
      return res.status(200).json({
        success: true,
        data: { point: null, distanceKm: null },
        message: 'No active starting point is within range of this location.',
      });
    }

    res.status(200).json({
      success: true,
      data: { point: result.point, distanceKm: result.distanceKm },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * F6's "no route from {start} to {destination}" recovery: lists active starting points, nearest
 * first, that actually have a route to `destinationId` — never a bare empty-is-ambiguous response,
 * `data` is always an array (possibly empty).
 */
exports.getReachableStartingPoints = async (req, res, next) => {
  try {
    const { lat, lng, destinationId, limit } = req.query;

    if (lat === undefined || lng === undefined || !destinationId) {
      return res.status(400).json({
        success: false,
        message: 'Please provide lat, lng, and destinationId query parameters',
      });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return res.status(400).json({ success: false, message: 'lat and lng must be numeric' });
    }

    const parsedLimit = limit !== undefined ? parseInt(limit, 10) : undefined;
    const results = await findReachableStartingPoints(latitude, longitude, destinationId, {
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    res.status(200).json({
      success: true,
      count: results.length,
      data: results,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Algorithm 1 (F6): the top-5 nearest active starting points by straight-line distance alone —
 * the raw candidate set the client reorders using real Mapbox walking distance when online, or
 * keeps as-is (labelled "approx.") when offline. Never applies the 3km auto-suggest threshold
 * itself — that decision happens after the client has whatever ordering it's going to use.
 */
exports.getNearestCandidates = async (req, res, next) => {
  try {
    const { lat, lng, limit } = req.query;

    if (lat === undefined || lng === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Please provide lat and lng query parameters',
      });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return res.status(400).json({ success: false, message: 'lat and lng must be numeric' });
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ success: false, message: 'lat/lng out of valid range' });
    }

    const parsedLimit = limit !== undefined ? parseInt(limit, 10) : undefined;
    const results = await findNearestCandidates(latitude, longitude, {
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    res.status(200).json({
      success: true,
      count: results.length,
      data: results,
    });
  } catch (error) {
    next(error);
  }
};

// ─── Admin endpoints ─────────────────────────────────────────────────────────

exports.getAllStartingPointsAdmin = async (req, res, next) => {
  try {
    const { status, type } = req.query;
    const query = {};
    if (status) query.status = status;
    if (type) query.type = type;

    const points = await StartingPoint.find(query).sort({ municipality: 1 });
    res.status(200).json({ success: true, count: points.length, data: points });
  } catch (error) {
    next(error);
  }
};

exports.createStartingPoint = async (req, res, next) => {
  try {
    const point = await StartingPoint.create(req.body);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_starting_point',
      entityType: 'starting_point',
      entityId: point._id,
      entityLabel: point.name,
      newValue: point.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Starting point created successfully',
      data: point,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'A starting point with that name already exists',
      });
    }
    next(error);
  }
};

exports.updateStartingPoint = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prev = await StartingPoint.findById(id);

    if (!prev) {
      return res.status(404).json({ success: false, message: 'Starting point not found' });
    }

    const updated = await StartingPoint.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'edited_starting_point',
      entityType: 'starting_point',
      entityId: updated._id,
      entityLabel: updated.name,
      previousValue: prev.toObject(),
      newValue: updated.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Starting point updated successfully',
      data: updated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'A starting point with that name already exists',
      });
    }
    next(error);
  }
};

exports.deactivateStartingPoint = async (req, res, next) => {
  try {
    const { id } = req.params;
    const point = await StartingPoint.findById(id);

    if (!point) {
      return res.status(404).json({ success: false, message: 'Starting point not found' });
    }

    point.status = point.status === 'active' ? 'inactive' : 'active';
    await point.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deactivated_starting_point',
      entityType: 'starting_point',
      entityId: point._id,
      entityLabel: point.name,
      newValue: { status: point.status },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: `Starting point '${point.name}' is now ${point.status}`,
      data: point,
    });
  } catch (error) {
    next(error);
  }
};
