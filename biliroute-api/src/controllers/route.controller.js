const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { logAudit } = require('../services/audit.service');
const { originFilterForName } = require('../services/startingPoint.service');
const SeaLane = require('../models/SeaLane');
const {
  laneMap, effectiveLane, stampLanes, saveLane, validCoordinates, isBoat, sameLine,
} = require('../services/seaLane.service');

// name → [lng, lat] for the ports/destinations a boat leg joins. Starting points count whether active
// or not (the Higatangan ports are leg ends though no longer starting points); a destination (an
// island) is used when no starting point has the name.
async function coordinatesByName(names) {
  const [points, destinations] = await Promise.all([
    StartingPoint.find({ name: { $in: names } }).select('name geoJson').lean(),
    Destination.find({ name: { $in: names } }).select('name geoJson').lean(),
  ]);
  const coords = new Map();
  for (const d of destinations) if (d.geoJson?.coordinates) coords.set(d.name, d.geoJson.coordinates);
  for (const p of points) if (p.geoJson?.coordinates) coords.set(p.name, p.geoJson.coordinates);
  return coords;
}

exports.getRoutes = async (req, res, next) => {
  try {
    const { destinationId, originName } = req.query;
    const query = { isActive: true };

    if (destinationId) query.destinationId = destinationId;
    if (originName) query.originName = await originFilterForName(originName);

    const routes = await Route.find(query)
      .populate('destinationId')
      .populate('activeAdvisoryIds');

    // A trip the road-network parts reach by land is composed when asked for, not read from stored routes.
    if (destinationId && originName) {
      const { composedRoutes, preferComposed } = require('../services/routeCandidates.service');
      const composed = await composedRoutes({ originName, destinationId });
      if (preferComposed(composed, routes.length)) {
        return res.status(200).json({ success: true, count: composed.length, data: composed });
      }
    }

    res.status(200).json({
      success: true,
      count: routes.length,
      data: routes,
    });
  } catch (error) {
    next(error);
  }
};

// GET /routes/sea-legs — every distinct boat leg used by an active route, with both ends'
// coordinates, for drawing the sea part of the network. Ends resolve to a starting point by name
// (active or not — the Higatangan ports are leg ends though no longer starting points), else to a
// destination. A leg's lane is the one traced in the admin ("Trace on map") on ANY route between
// the same two places, active or not, in either direction — e.g. a lane traced on an older "Boat"
// route still draws the active "Boat Charter" route over the same crossing.
exports.getSeaLegs = async (req, res, next) => {
  try {
    // Active routes first, then the most recently edited, so their lane wins when several exist.
    const routes = await Route.find({ 'steps.transportMode': /boat|ferry/i })
      .select('isActive steps')
      .sort({ isActive: -1, updatedAt: -1 })
      .lean();

    const legs = new Map();
    const lanes = new Map(); // "from\0to" → traced [lng, lat] pairs, stored in both directions
    for (const route of routes) {
      for (const step of route.steps || []) {
        if (!/boat|ferry/i.test(step.transportMode || '')) continue;
        const traced = step.customPolyline?.coordinates;
        if (Array.isArray(traced) && traced.length >= 2) {
          const there = `${step.fromName}\u0000${step.toName}`;
          const back = `${step.toName}\u0000${step.fromName}`;
          if (!lanes.has(there)) lanes.set(there, traced);
          if (!lanes.has(back)) lanes.set(back, [...traced].reverse());
        }
        if (!route.isActive) continue;
        const key = `${step.fromName}\u0000${step.toName}`;
        const leg = legs.get(key) || {
          fromName: step.fromName,
          toName: step.toName,
          transportMode: step.transportMode,
          routeCount: 0,
        };
        leg.routeCount += 1;
        legs.set(key, leg);
      }
    }
    for (const [key, leg] of legs) leg.polyline = lanes.get(key) || null; // lines still on route steps

    // The stored lanes (SeaLane — the source of truth) win over any line found on a route step.
    const stored = await laneMap();
    for (const leg of legs.values()) {
      const lane = effectiveLane(stored, leg.fromName, leg.toName);
      if (lane) leg.polyline = lane.coordinates;
    }

    const names = [...new Set([...legs.values()].flatMap((l) => [l.fromName, l.toName]))];
    const coords = await coordinatesByName(names);

    const data = [...legs.values()]
      .map((l) => ({ ...l, from: coords.get(l.fromName) || null, to: coords.get(l.toName) || null }))
      .filter((l) => l.from && l.to);

    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    next(error);
  }
};

// GET /routes/sea-lanes (admin) — every boat leg any route uses (and any stored lane no route uses),
// with the lane in effect, how many routes use it, and how many route steps carry a line that
// differs from it (`outOfSync`) or a line where no lane is stored (`unmanagedCopies`).
exports.getSeaLanes = async (req, res, next) => {
  try {
    const [routes, stored] = await Promise.all([
      Route.find({ 'steps.transportMode': /boat|ferry/i }).select('isActive steps').lean(),
      laneMap(),
    ]);

    const legs = new Map();
    const entry = (fromName, toName, transportMode) => {
      const k = `${fromName}\u0000${toName}`;
      if (!legs.has(k)) {
        legs.set(k, { fromName, toName, transportMode, routes: 0, activeRoutes: 0, outOfSync: 0, unmanagedCopies: 0 });
      }
      return legs.get(k);
    };
    for (const route of routes) {
      for (const step of route.steps || []) {
        if (!isBoat(step.transportMode)) continue;
        const leg = entry(step.fromName, step.toName, step.transportMode);
        leg.routes += 1;
        if (route.isActive) leg.activeRoutes += 1;
        const lane = effectiveLane(stored, step.fromName, step.toName);
        const line = step.customPolyline?.coordinates;
        if (lane) {
          if (!sameLine(line, lane.coordinates)) leg.outOfSync += 1;
        } else if (Array.isArray(line) && line.length >= 2) {
          leg.unmanagedCopies += 1;
        }
      }
    }
    for (const lane of stored.values()) entry(lane.fromName, lane.toName, 'Boat');

    const coords = await coordinatesByName([...new Set([...legs.values()].flatMap((l) => [l.fromName, l.toName]))]);
    const data = [...legs.values()]
      .map((leg) => {
        const lane = effectiveLane(stored, leg.fromName, leg.toName);
        return {
          ...leg,
          hasLane: !!lane,
          laneIsReversed: lane?.derivedFromReverse ?? false,
          coordinates: lane ? lane.coordinates : null,
          points: lane ? lane.coordinates.length : 0,
          lastEdited: lane?.doc.updatedAt ?? null,
          from: coords.get(leg.fromName) || null,
          to: coords.get(leg.toName) || null,
        };
      })
      .sort((a, b) => b.routes - a.routes || a.fromName.localeCompare(b.fromName));

    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    next(error);
  }
};

// PUT /routes/sea-lanes (admin) — { fromName, toName, coordinates | null, mirrorReverse? }. Saves the
// lane once and writes it onto every route's boat steps for that crossing (null deletes it).
exports.putSeaLane = async (req, res, next) => {
  try {
    const { fromName, toName, coordinates, mirrorReverse } = req.body || {};
    if (typeof fromName !== 'string' || !fromName.trim() || typeof toName !== 'string' || !toName.trim()) {
      return res.status(400).json({ success: false, message: 'fromName and toName are required.' });
    }
    if (coordinates !== null && !validCoordinates(coordinates)) {
      return res.status(400).json({
        success: false,
        message: 'coordinates must be null or an array of at least 2 [longitude, latitude] pairs.',
      });
    }
    if (coordinates === null && !(await SeaLane.exists({ fromName: fromName.trim(), toName: toName.trim() }))) {
      return res.status(404).json({ success: false, message: `No lane is stored for ${fromName} → ${toName}.` });
    }

    const result = await saveLane({
      fromName, toName, coordinates, mirrorReverse: mirrorReverse === true, actorId: req.userId,
    });
    const subject = result.lane || result.previous;

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'modified_sea_lane',
      entityType: 'route',
      entityId: subject._id,
      entityLabel: `Sea lane ${fromName.trim()} → ${toName.trim()}`,
      previousValue: result.previous ? { points: result.previous.coordinates.length } : null,
      newValue: {
        points: coordinates ? coordinates.length : 0,
        deleted: coordinates === null,
        mirroredReverse: mirrorReverse === true,
        routesUpdated: result.routesUpdated,
        reverseRoutesUpdated: result.reverseRoutesUpdated,
      },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: coordinates === null ? 'Sea lane deleted' : 'Sea lane saved',
      data: {
        lane: result.lane,
        mirroredLane: result.mirroredLane,
        routesUpdated: result.routesUpdated,
        reverseRoutesUpdated: result.reverseRoutesUpdated,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getRouteById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const route = await Route.findById(id)
      .populate('destinationId')
      .populate('activeAdvisoryIds');

    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found' });
    }

    res.status(200).json({
      success: true,
      data: route,
    });
  } catch (error) {
    next(error);
  }
};

exports.createRoute = async (req, res, next) => {
  try {
    const routeData = req.body;

    // Verify steps exist and calculate totals if not provided
    if (!routeData.steps || routeData.steps.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Route must contain at least one step. Steps must be embedded inside the route document.',
      });
    }

    if (!routeData.totalFarePHP) {
      routeData.totalFarePHP = routeData.steps.reduce((sum, s) => sum + (s.farePHP || 0), 0);
    }
    if (!routeData.totalDurationMinutes) {
      routeData.totalDurationMinutes = routeData.steps.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
    }
    if (routeData.numberOfTransfers === undefined) {
      routeData.numberOfTransfers = Math.max(0, routeData.steps.length - 1);
    }

    // Boat steps always carry the stored lane for their crossing (see seaLane.service.js).
    routeData.steps = await stampLanes(routeData.steps);

    const route = await Route.create(routeData);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_route',
      entityType: 'route',
      entityId: route._id,
      entityLabel: `${route.originName} → ${route.destinationName} (${route.label})`,
      newValue: route.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Route created successfully',
      data: route,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateRoute = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prevRoute = await Route.findById(id);

    if (!prevRoute) {
      return res.status(404).json({ success: false, message: 'Route not found' });
    }

    if (Array.isArray(req.body.steps)) req.body.steps = await stampLanes(req.body.steps);

    const updatedRoute = await Route.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'modified_route',
      entityType: 'route',
      entityId: updatedRoute._id,
      entityLabel: `${updatedRoute.originName} → ${updatedRoute.destinationName}`,
      previousValue: prevRoute.toObject(),
      newValue: updatedRoute.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Route updated successfully',
      data: updatedRoute,
    });
  } catch (error) {
    next(error);
  }
};

exports.deactivateRoute = async (req, res, next) => {
  try {
    const { id } = req.params;
    const route = await Route.findById(id);

    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found' });
    }

    route.isActive = false;
    await route.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'modified_route',
      entityType: 'route',
      entityId: route._id,
      entityLabel: `${route.originName} → ${route.destinationName}`,
      newValue: { isActive: false },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Route deactivated successfully',
      data: route,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteRoute = async (req, res, next) => {
  try {
    const { id } = req.params;
    const route = await Route.findByIdAndDelete(id);

    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found' });
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deleted_route',
      entityType: 'route',
      entityId: route._id,
      entityLabel: `${route.originName} → ${route.destinationName}`,
      previousValue: route.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Route deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
