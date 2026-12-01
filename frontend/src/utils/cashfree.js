import axiosClient from './axiosClient';

const SDK_SRC = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let sdkPromise = null;

// Load Cashfree's checkout SDK once, on demand.
const loadCashfree = () => {
  if (window.Cashfree) return Promise.resolve(true);
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = SDK_SRC;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        sdkPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }
  return sdkPromise;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ask the server whether an order is paid. Retries briefly, because the bank
 * confirmation can arrive a few seconds after the checkout closes.
 * Resolves { status: 'paid' | 'pending' | 'failed', proUntil? }.
 */
export const confirmProOrder = async (orderId, attempts = 5) => {
  for (let i = 0; i < attempts; i++) {
    try {
      const { data, status } = await axiosClient.post('/payment/verify', { orderId });
      if (status === 200 && data.status === 'paid') return data;
    } catch (err) {
      if (err.response?.status === 402) return { status: 'failed' };
      if (err.response?.status !== 502) throw new Error(err.response?.data?.message || 'Could not confirm the payment.');
    }
    if (i < attempts - 1) await sleep(2000);
  }
  return { status: 'pending' };
};

/**
 * Buy a Codzy Pro plan with Cashfree Checkout (opens as a popup).
 * Resolves { status: 'paid', proUntil } | { status: 'pending' } |
 * { status: 'dismissed' }; rejects with an Error whose message is safe to show.
 */
export const startProCheckout = async (planId, phone) => {
  const loaded = await loadCashfree();
  if (!loaded) throw new Error('Could not load the payment page. Check your connection and try again.');

  let order;
  try {
    ({ data: order } = await axiosClient.post('/payment/create-order', { plan: planId, phone }));
  } catch (err) {
    throw new Error(err.response?.data?.message || 'Could not start the payment.');
  }

  const cashfree = window.Cashfree({ mode: order.mode });
  const result = await cashfree.checkout({
    paymentSessionId: order.paymentSessionId,
    redirectTarget: '_modal'
  });

  // Whatever the popup reports, the server checks the order with Cashfree.
  const confirmed = await confirmProOrder(order.orderId, result?.paymentDetails ? 5 : 1);
  if (confirmed.status === 'paid') return confirmed;
  if (result?.error && !result?.paymentDetails) return { status: 'dismissed' };
  return confirmed;
};

export const formatRupees = (paise) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
