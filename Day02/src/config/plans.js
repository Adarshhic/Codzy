// Codzy Pro plans. Prices are set here on the server only; the browser
// just sends the plan name, so nobody can change what they pay.
// Amounts are in paise (₹1 = 100 paise), as stored in the payments table.
const PLANS = {
  monthly: { id: 'monthly', name: 'Pro Monthly', amount: 14900, currency: 'INR', days: 30 },
  yearly: { id: 'yearly', name: 'Pro Yearly', amount: 119900, currency: 'INR', days: 365 }
};

// Free users get this many AI doubt-solver messages per day (UTC).
const FREE_AI_DAILY_LIMIT = 5;

module.exports = { PLANS, FREE_AI_DAILY_LIMIT };
