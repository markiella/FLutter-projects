/**
 * Role-based access control middleware.
 * Usage: restrictTo('admin') or restrictTo('admin', 'tourist')
 */
const restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden. Role '${req.user.role}' is not authorized to perform this action. Required role(s): ${roles.join(', ')}`,
      });
    }

    next();
  };
};

module.exports = { restrictTo };
