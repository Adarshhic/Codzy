const prisma = require('../config/prisma');
const { FREE_AI_DAILY_LIMIT } = require('../config/plans');
const { isProActive } = require('../utils/pro');

// Use after userMiddleware. Pro users are unlimited; free users get
// FREE_AI_DAILY_LIMIT AI messages per UTC day.
const aiQuota = async (req, res, next) => {
  try {
    if (isProActive(req.user)) return next();

    const day = new Date().toISOString().slice(0, 10);
    // Atomic increment, so parallel requests can't slip past the limit.
    const rows = await prisma.$queryRaw`
      INSERT INTO "ai_usage" ("userId", "day", "count") VALUES (${req.user.id}, ${day}, 1)
      ON CONFLICT ("userId", "day") DO UPDATE SET "count" = "ai_usage"."count" + 1
      RETURNING "count"`;
    const used = Number(rows[0].count);

    res.set('X-AI-Remaining', String(Math.max(FREE_AI_DAILY_LIMIT - used, 0)));
    if (used > FREE_AI_DAILY_LIMIT) {
      return res.status(403).json({
        code: 'AI_LIMIT',
        limit: FREE_AI_DAILY_LIMIT,
        message: `You've used your ${FREE_AI_DAILY_LIMIT} free AI messages for today. Upgrade to Codzy Pro for unlimited help.`
      });
    }
    next();
  } catch (error) {
    console.error('AI quota error:', error);
    res.status(500).json({ message: 'Could not check AI usage' });
  }
};

module.exports = aiQuota;
