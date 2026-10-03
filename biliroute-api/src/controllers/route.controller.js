const Route = require('../models/Route');
const { logAudit } = require('../services/audit.service');

exports.getRoutes = async (req, res, next) => {
  try {
    const { destinationId, originName } = req.query;
    const query = { isActive: true };

    if (destinationId) query.destinationId = destinationId;
    if (originName) query.originName = new RegExp(`^${originName}$`, 'i');

    const routes = await Route.find(query)
      .populate('destinationId')
      .populate('activeAdvisoryIds');

    res.status(200).json({
      success: true,
      count: routes.length,
      data: routes,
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
