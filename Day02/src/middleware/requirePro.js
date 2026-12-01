const { isProActive } = require('../utils/pro');

// Use after userMiddleware. Responds 403 with code PRO_REQUIRED so the
// frontend can show an upgrade prompt.
const requirePro = (feature) => (req, res, next) => {
  if (isProActive(req.user)) return next();
  return res.status(403).json({
    code: 'PRO_REQUIRED',
    feature,
    message: `${feature} is a Codzy Pro feature. Upgrade to unlock it.`
  });
};

module.exports = requirePro;
