const prisma = require('../config/prisma');
const { PLANS } = require('../config/plans');

const DAY_MS = 24 * 60 * 60 * 1000;

// Admins always have Pro features (they manage videos and content).
const isProActive = (user) =>
  Boolean(
    user &&
    (user.role === 'Admin' || (user.proUntil && new Date(user.proUntil) > new Date()))
  );

// Fields to add to any "user" object the API returns.
const proFields = (user) => ({
  isPro: isProActive(user),
  proUntil: user?.proUntil || null
});

/**
 * Mark a payment-provider order as paid and extend the user's Pro.
 * Safe to call more than once for the same order (the browser's verify call
 * and the webhook both call it): only the first call extends Pro.
 * Returns { applied, payment, proUntil }.
 */
const markOrderPaid = async ({ providerOrderId, providerPaymentId }) => {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerOrderId } });
    if (!payment) return { applied: false, payment: null, proUntil: null };

    // Claim the payment: only one caller can move it to "paid".
    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: { not: 'paid' } },
      data: { status: 'paid', providerPaymentId, paidAt: new Date() }
    });
    if (claimed.count === 0) {
      const user = await tx.user.findUnique({ where: { id: payment.userId }, select: { proUntil: true } });
      return { applied: false, payment, proUntil: user?.proUntil || null };
    }

    const plan = PLANS[payment.plan];
    const user = await tx.user.findUnique({ where: { id: payment.userId }, select: { proUntil: true } });
    const now = new Date();
    // Renewing early stacks on top of the time left.
    const start = user?.proUntil && user.proUntil > now ? user.proUntil : now;
    const proUntil = new Date(start.getTime() + plan.days * DAY_MS);

    await tx.user.update({ where: { id: payment.userId }, data: { proUntil } });
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: { proFrom: start, proUntil }
    });
    return { applied: true, payment: updated, proUntil };
  });
};

module.exports = { isProActive, proFields, markOrderPaid };
