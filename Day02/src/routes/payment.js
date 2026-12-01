const express = require('express');
const userMiddleware = require('../middleware/userMiddleware');
const { getPlans, getStatus, createOrder, verifyPayment } = require('../controllers/payment');

// The webhook route is mounted separately in index.js, before express.json(),
// because Razorpay's signature is computed over the raw request body.
const paymentRouter = express.Router();

paymentRouter.get('/plans', getPlans);
paymentRouter.get('/status', userMiddleware, getStatus);
paymentRouter.post('/create-order', userMiddleware, createOrder);
paymentRouter.post('/verify', userMiddleware, verifyPayment);

module.exports = paymentRouter;
