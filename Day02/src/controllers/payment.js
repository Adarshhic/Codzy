const crypto = require('crypto');
const prisma = require('../config/prisma');
const { PLANS } = require('../config/plans');
const { generateId } = require('../utils/idGenerator');
const { markOrderPaid, proFields } = require('../utils/pro');

// ---------- Cashfree Payment Gateway (PG API) ----------
const CF_API_VERSION = '2023-08-01';
const cfMode = () => (process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox');
const cfBase = () =>
  cfMode() === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
const cfConfigured = () => Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);

const cfRequest = async (method, path, body) => {
  const res = await fetch(cfBase() + path, {
    method,
    headers: {
      'x-client-id': process.env.CASHFREE_APP_ID,
      'x-client-secret': process.env.CASHFREE_SECRET_KEY,
      'x-api-version': CF_API_VERSION,
      'content-type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Cashfree request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
};

// Constant-time comparison so signatures can't be guessed byte by byte.
const safeEqual = (a, b) => {
  const ab = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

/**
 * Ask Cashfree for the order's real status and apply it. Never trusts the
 * browser or the webhook body for whether an order was paid.
 * Returns { status: 'paid' | 'pending' | 'failed', proUntil? }.
 */
const confirmOrder = async (payment) => {
  const order = await cfRequest('GET', `/orders/${encodeURIComponent(payment.providerOrderId)}`);
  const amountPaise = Math.round(Number(order.order_amount) * 100);

  if (order.order_status === 'PAID') {
    if (amountPaise !== payment.amount || order.order_currency !== payment.currency) {
      console.warn(`Cashfree amount mismatch for ${payment.providerOrderId}`);
      return { status: 'failed' };
    }
    let providerPaymentId = null;
    try {
      const attempts = await cfRequest('GET', `/orders/${encodeURIComponent(payment.providerOrderId)}/payments`);
      const success = (attempts || []).find((p) => p.payment_status === 'SUCCESS');
      providerPaymentId = success ? String(success.cf_payment_id) : null;
    } catch (e) {
      console.warn('Could not fetch Cashfree payment id:', e.message);
    }
    const result = await markOrderPaid({ providerOrderId: payment.providerOrderId, providerPaymentId });
    return { status: 'paid', proUntil: result.proUntil };
  }

  if (order.order_status === 'EXPIRED' || order.order_status === 'TERMINATED') {
    await prisma.payment.updateMany({
      where: { id: payment.id, status: 'created' },
      data: { status: 'failed' }
    });
    return { status: 'failed' };
  }
  return { status: 'pending' }; // ACTIVE: not paid (yet)
};

const publicPlans = () =>
  Object.values(PLANS).map(({ id, name, amount, currency, days }) => ({ id, name, amount, currency, days }));

// GET /payment/plans (public)
const getPlans = (req, res) => {
  res.status(200).json({ plans: publicPlans(), enabled: cfConfigured(), mode: cfMode() });
};

// GET /payment/status
const getStatus = async (req, res) => {
  const payments = await prisma.payment.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true, plan: true, amount: true, currency: true, status: true,
      providerOrderId: true, proUntil: true, paidAt: true, createdAt: true
    }
  });
  res.status(200).json({ ...proFields(req.user), payments });
};

// POST /payment/create-order  { plan: "monthly" | "yearly", phone: "9876543210" }
const createOrder = async (req, res) => {
  try {
    if (!cfConfigured()) {
      return res.status(503).json({ message: 'Payments are not configured on the server yet.' });
    }

    const plan = PLANS[req.body?.plan];
    if (!plan) {
      return res.status(400).json({ message: `plan must be one of: ${Object.keys(PLANS).join(', ')}` });
    }
    // Cashfree requires a customer phone number.
    const phone = String(req.body?.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ message: 'Please enter a valid 10-digit Indian mobile number.' });
    }

    const paymentId = generateId();
    const providerOrderId = `codzy_${paymentId}`;
    const clientUrl = (process.env.CLIENT_URL || '').split(',')[0].trim().replace(/\/$/, '');

    const order = await cfRequest('POST', '/orders', {
      order_id: providerOrderId,
      order_amount: plan.amount / 100,
      order_currency: plan.currency,
      order_note: plan.name,
      customer_details: {
        customer_id: req.user.id,
        customer_name: [req.user.FirstName, req.user.LastName].filter(Boolean).join(' '),
        customer_email: req.user.EmailId,
        customer_phone: phone
      },
      order_meta: clientUrl.startsWith('https://')
        ? { return_url: `${clientUrl}/pricing?order_id={order_id}` }
        : undefined,
      order_tags: { plan: plan.id, userId: req.user.id }
    });

    await prisma.payment.create({
      data: {
        id: paymentId,
        userId: req.user.id,
        plan: plan.id,
        amount: plan.amount,
        currency: plan.currency,
        status: 'created',
        provider: 'cashfree',
        providerOrderId
      }
    });

    res.status(201).json({
      orderId: providerOrderId,
      paymentSessionId: order.payment_session_id,
      mode: cfMode(),
      amount: plan.amount,
      currency: plan.currency,
      plan: { id: plan.id, name: plan.name, days: plan.days }
    });
  } catch (error) {
    console.error('Create order error:', error.message);
    res.status(502).json({ message: 'Could not start the payment. Please try again.' });
  }
};

// POST /payment/verify  { orderId }  (called by the browser after checkout)
const verifyPayment = async (req, res) => {
  try {
    const orderId = String(req.body?.orderId || '');
    if (!orderId) return res.status(400).json({ message: 'Missing orderId' });
    if (!cfConfigured()) {
      return res.status(503).json({ message: 'Payments are not configured on the server yet.' });
    }

    const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId } });
    if (!payment || payment.userId !== req.user.id) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const result = await confirmOrder(payment);
    if (result.status === 'paid') {
      return res.status(200).json({
        status: 'paid',
        message: 'Payment successful. Codzy Pro is active!',
        isPro: true,
        proUntil: result.proUntil
      });
    }
    if (result.status === 'failed') {
      return res.status(402).json({ status: 'failed', message: 'Payment was not completed.' });
    }
    return res.status(202).json({ status: 'pending', message: 'Payment not completed yet.' });
  } catch (error) {
    console.error('Verify payment error:', error.message);
    res.status(502).json({ message: 'Could not confirm the payment with Cashfree' });
  }
};

// POST /payment/webhook  (called by Cashfree; body is the raw JSON buffer)
// Backup for when the browser closes before /verify runs.
const handleWebhook = async (req, res) => {
  try {
    if (!cfConfigured()) return res.status(503).json({ message: 'Webhook not configured' });

    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const timestamp = req.headers['x-webhook-timestamp'];
    const signature = req.headers['x-webhook-signature'];
    const expected = crypto
      .createHmac('sha256', process.env.CASHFREE_SECRET_KEY)
      .update(String(timestamp || '') + raw)
      .digest('base64');
    if (!timestamp || !safeEqual(expected, signature)) {
      return res.status(400).json({ message: 'Invalid signature' });
    }

    let event = {};
    try { event = JSON.parse(raw); } catch { /* test pings may not be JSON */ }
    const orderId = event?.data?.order?.order_id;

    if (orderId) {
      const payment = await prisma.payment.findUnique({ where: { providerOrderId: String(orderId) } });
      // Whatever the event says, re-check the order with Cashfree.
      if (payment && payment.status !== 'paid') await confirmOrder(payment);
    }

    // 200 for every valid signature so Cashfree doesn't keep retrying.
    res.status(200).json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error.message);
    res.status(500).json({ message: 'Webhook processing failed' });
  }
};

module.exports = { getPlans, getStatus, createOrder, verifyPayment, handleWebhook };
