const crypto = require('crypto');
const Razorpay = require('razorpay');
const prisma = require('../config/prisma');
const { PLANS } = require('../config/plans');
const { generateId } = require('../utils/idGenerator');
const { markOrderPaid, proFields } = require('../utils/pro');

let razorpayClient = null;
const getRazorpay = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return null;
  if (!razorpayClient) {
    razorpayClient = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });
  }
  return razorpayClient;
};

const hmacHex = (secret, data) =>
  crypto.createHmac('sha256', secret).update(data).digest('hex');

// Constant-time comparison so signatures can't be guessed byte by byte.
const safeEqual = (a, b) => {
  const ab = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

const publicPlans = () =>
  Object.values(PLANS).map(({ id, name, amount, currency, days }) => ({ id, name, amount, currency, days }));

// GET /payment/plans (public)
const getPlans = (req, res) => {
  res.status(200).json({
    plans: publicPlans(),
    keyId: process.env.RAZORPAY_KEY_ID || null,
    enabled: Boolean(getRazorpay())
  });
};

// GET /payment/status
const getStatus = async (req, res) => {
  const payments = await prisma.payment.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true, plan: true, amount: true, currency: true, status: true,
      razorpayPaymentId: true, proUntil: true, paidAt: true, createdAt: true
    }
  });
  res.status(200).json({ ...proFields(req.user), payments });
};

// POST /payment/create-order  { plan: "monthly" | "yearly" }
const createOrder = async (req, res) => {
  try {
    const razorpay = getRazorpay();
    if (!razorpay) {
      return res.status(503).json({ message: 'Payments are not configured on the server yet.' });
    }

    const plan = PLANS[req.body?.plan];
    if (!plan) {
      return res.status(400).json({ message: `plan must be one of: ${Object.keys(PLANS).join(', ')}` });
    }

    const paymentId = generateId();
    const order = await razorpay.orders.create({
      amount: plan.amount,
      currency: plan.currency,
      receipt: `codzy_${paymentId}`,
      notes: { userId: req.user.id, plan: plan.id, paymentId }
    });

    await prisma.payment.create({
      data: {
        id: paymentId,
        userId: req.user.id,
        plan: plan.id,
        amount: plan.amount,
        currency: plan.currency,
        status: 'created',
        razorpayOrderId: order.id
      }
    });

    res.status(201).json({
      orderId: order.id,
      amount: plan.amount,
      currency: plan.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      plan: { id: plan.id, name: plan.name, days: plan.days },
      prefill: {
        name: [req.user.FirstName, req.user.LastName].filter(Boolean).join(' '),
        email: req.user.EmailId
      }
    });
  } catch (error) {
    console.error('Create order error:', error?.error || error);
    res.status(502).json({ message: 'Could not start the payment. Please try again.' });
  }
};

// POST /payment/verify  (called by the browser after Razorpay Checkout succeeds)
const verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing payment details' });
    }
    if (!process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ message: 'Payments are not configured on the server yet.' });
    }

    const expected = hmacHex(process.env.RAZORPAY_KEY_SECRET, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (!safeEqual(expected, razorpay_signature)) {
      return res.status(400).json({ message: 'Payment verification failed' });
    }

    const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: String(razorpay_order_id) } });
    if (!payment || payment.userId !== req.user.id) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const result = await markOrderPaid({
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId: String(razorpay_payment_id)
    });

    res.status(200).json({
      message: 'Payment successful. Codzy Pro is active!',
      isPro: true,
      proUntil: result.proUntil
    });
  } catch (error) {
    console.error('Verify payment error:', error);
    res.status(500).json({ message: 'Could not verify the payment' });
  }
};

// POST /payment/webhook  (called by Razorpay; body is the raw JSON buffer)
// Backup for when the browser closes before /verify runs.
const handleWebhook = async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ message: 'Webhook not configured' });

    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const signature = req.headers['x-razorpay-signature'];
    if (!safeEqual(hmacHex(secret, raw), signature)) {
      return res.status(400).json({ message: 'Invalid signature' });
    }

    const event = JSON.parse(raw.toString('utf8'));
    const paymentEntity = event?.payload?.payment?.entity;
    const orderId = event?.payload?.order?.entity?.id || paymentEntity?.order_id;

    if ((event.event === 'payment.captured' || event.event === 'order.paid') && orderId && paymentEntity?.id) {
      const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: orderId } });
      if (payment && Number(paymentEntity.amount) === payment.amount) {
        await markOrderPaid({ razorpayOrderId: orderId, razorpayPaymentId: paymentEntity.id });
      } else if (payment) {
        console.warn(`Webhook amount mismatch for order ${orderId}`);
      }
    } else if (event.event === 'payment.failed' && orderId) {
      await prisma.payment.updateMany({
        where: { razorpayOrderId: orderId, status: 'created' },
        data: { status: 'failed' }
      });
    }

    // Always 200 for valid signatures so Razorpay doesn't retry handled events.
    res.status(200).json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ message: 'Webhook processing failed' });
  }
};

module.exports = { getPlans, getStatus, createOrder, verifyPayment, handleWebhook };
