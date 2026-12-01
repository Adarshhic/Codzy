import axiosClient from './axiosClient';

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptPromise = null;

// Load Razorpay Checkout once, on demand.
export const loadRazorpay = () => {
  if (window.Razorpay) return Promise.resolve(true);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = CHECKOUT_SRC;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        scriptPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
};

/**
 * Buy a Codzy Pro plan. Resolves with { status: 'paid', proUntil } or
 * { status: 'dismissed' }; rejects with an Error whose message is safe to show.
 */
export const startProCheckout = async (planId) => {
  const loaded = await loadRazorpay();
  if (!loaded) throw new Error('Could not load Razorpay. Check your connection and try again.');

  let order;
  try {
    ({ data: order } = await axiosClient.post('/payment/create-order', { plan: planId }));
  } catch (err) {
    throw new Error(err.response?.data?.message || 'Could not start the payment.');
  }

  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'Codzy',
      description: order.plan.name,
      prefill: order.prefill,
      theme: { color: '#6366f1' },
      handler: async (response) => {
        try {
          const { data } = await axiosClient.post('/payment/verify', response);
          resolve({ status: 'paid', proUntil: data.proUntil });
        } catch (err) {
          reject(new Error(
            err.response?.data?.message ||
            'Payment received but not confirmed yet. It will be applied shortly; refresh in a minute.'
          ));
        }
      },
      modal: { ondismiss: () => resolve({ status: 'dismissed' }) }
    });
    rzp.on('payment.failed', (resp) => {
      // Razorpay keeps the modal open so the user can retry; just log it.
      console.warn('Razorpay payment failed:', resp?.error?.description);
    });
    rzp.open();
  });
};

export const formatRupees = (paise) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
