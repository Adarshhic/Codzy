import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useDispatch, useSelector } from 'react-redux';
import { Check, Crown, Sparkles, Video, Bot, X, Loader2, ShieldCheck, Phone } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import Navbar from '../components/Navbar';
import axiosClient from '../utils/axiosClient';
import { checkAuth } from '../authSlice';
import { startProCheckout, confirmProOrder, formatRupees } from '../utils/cashfree';

const FALLBACK_PLANS = [
  { id: 'monthly', name: 'Pro Monthly', amount: 14900, currency: 'INR', days: 30 },
  { id: 'yearly', name: 'Pro Yearly', amount: 119900, currency: 'INR', days: 365 }
];

const FEATURES = [
  { label: 'Problems, code runner & submissions', free: true, pro: true },
  { label: 'Study groups & live sessions', free: true, pro: true },
  { label: 'Join mock interviews as a candidate', free: true, pro: true },
  { label: 'AI doubt-solver', free: '5 messages / day', pro: 'Unlimited', icon: Bot },
  { label: 'Host mock interviews', free: false, pro: true, icon: Video },
  { label: 'Solution video editorials', free: false, pro: true, icon: Sparkles }
];

const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function Cell({ value }) {
  if (value === true) return <Check className="w-4 h-4 text-emerald-400 mx-auto" />;
  if (value === false) return <X className="w-4 h-4 text-zinc-600 mx-auto" />;
  return <span className="text-xs text-zinc-300">{value}</span>;
}

export default function Pricing() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useSelector((state) => state.auth);
  const [plans, setPlans] = useState(FALLBACK_PLANS);
  const [enabled, setEnabled] = useState(true);
  const [busyPlan, setBusyPlan] = useState(null);
  const [phone, setPhone] = useState(() => localStorage.getItem('codzy_phone') || '');
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    axiosClient.get('/payment/plans')
      .then(({ data }) => {
        if (data.plans?.length) setPlans(data.plans);
        setEnabled(data.enabled !== false);
      })
      .catch(() => {});
  }, []);

  const monthly = plans.find((p) => p.id === 'monthly');
  const yearly = plans.find((p) => p.id === 'yearly');
  const yearlySaving = monthly && yearly
    ? Math.round((1 - yearly.amount / (monthly.amount * 12)) * 100)
    : 0;

  const celebrate = async (proUntil) => {
    await dispatch(checkAuth());
    confetti({ particleCount: 140, spread: 80, origin: { y: 0.6 } });
    toast.success(`Codzy Pro is active until ${formatDate(proUntil)}!`, { duration: 5000 });
  };

  // Returning from a full-page payment (?order_id=...): confirm it.
  useEffect(() => {
    const orderId = searchParams.get('order_id');
    if (!orderId || !isAuthenticated) return;
    setSearchParams({}, { replace: true });
    confirmProOrder(orderId)
      .then((r) => {
        if (r.status === 'paid') celebrate(r.proUntil);
        else if (r.status === 'failed') toast.error('Payment was not completed.');
        else toast('Payment is still processing. Pro will turn on as soon as it is confirmed.', { icon: '⏳' });
      })
      .catch((err) => toast.error(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  const phoneDigits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const phoneValid = /^[6-9]\d{9}$/.test(phoneDigits);

  const handleBuy = async (planId) => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    if (!phoneValid) {
      toast.error('Enter your 10-digit mobile number first (needed by the payment provider).');
      return;
    }
    localStorage.setItem('codzy_phone', phoneDigits);
    setBusyPlan(planId);
    try {
      const result = await startProCheckout(planId, phoneDigits);
      if (result.status === 'paid') await celebrate(result.proUntil);
      else if (result.status === 'failed') toast.error('Payment was not completed.');
      else if (result.status === 'pending') {
        toast('Payment is still processing. Pro will turn on as soon as it is confirmed.', { icon: '⏳', duration: 6000 });
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <header className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-semibold">
            <Crown className="w-3.5 h-3.5" /> Codzy Pro
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Practice without limits
          </h1>
          <p className="text-zinc-400 max-w-xl mx-auto text-sm sm:text-base">
            Unlimited AI help, solution videos and hosted mock interviews. One-time payment, no auto-renewal.
          </p>
          {user?.isPro && user?.role !== 'Admin' && user?.proUntil && (
            <p className="inline-flex items-center gap-2 text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-2">
              <ShieldCheck className="w-4 h-4" />
              You're on Pro until {formatDate(user.proUntil)}. Buying again adds more time.
            </p>
          )}
          {user?.role === 'Admin' && (
            <p className="text-sm text-zinc-400">Admins have every Pro feature already.</p>
          )}
        </header>

        {!enabled && (
          <p className="text-center text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3">
            Payments aren't switched on yet. Please check back soon.
          </p>
        )}

        {isAuthenticated && enabled && user?.role !== 'Admin' && (
          <div className="max-w-sm mx-auto">
            <label htmlFor="pro-phone" className="block text-xs font-medium text-zinc-400 mb-1.5">
              Mobile number (for payment receipts)
            </label>
            <div className={`flex items-center gap-2 px-3 rounded-xl bg-zinc-900 border ${
              phone && !phoneValid ? 'border-red-500/50' : 'border-white/[0.08] focus-within:border-indigo-500/60'
            }`}>
              <Phone className="w-4 h-4 text-zinc-500" />
              <span className="text-sm text-zinc-500">+91</span>
              <input
                id="pro-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98765 43210"
                className="flex-1 bg-transparent py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none"
              />
            </div>
          </div>
        )}

        <section className="grid gap-6 md:grid-cols-2">
          {[monthly, yearly].filter(Boolean).map((plan) => {
            const isYearly = plan.id === 'yearly';
            const busy = busyPlan === plan.id;
            return (
              <div
                key={plan.id}
                className={`relative rounded-2xl p-6 sm:p-8 border flex flex-col gap-5 ${
                  isYearly
                    ? 'bg-gradient-to-b from-indigo-500/10 to-zinc-900 border-indigo-500/40 shadow-xl shadow-indigo-500/10'
                    : 'bg-zinc-900/60 border-white/[0.08]'
                }`}
              >
                {isYearly && yearlySaving > 0 && (
                  <span className="absolute -top-3 right-6 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500 text-white">
                    Save {yearlySaving}%
                  </span>
                )}
                <div>
                  <h2 className="text-lg font-semibold text-white">{plan.name}</h2>
                  <p className="text-xs text-zinc-500 mt-1">{plan.days} days of Pro</p>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-white">{formatRupees(plan.amount)}</span>
                  <span className="text-sm text-zinc-500">/ {isYearly ? 'year' : 'month'}</span>
                </div>
                {isYearly && monthly && (
                  <p className="text-xs text-zinc-400 -mt-3">
                    That's {formatRupees(Math.round(plan.amount / 12))} a month
                  </p>
                )}
                <ul className="space-y-2 text-sm text-zinc-300 flex-1">
                  <li className="flex gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />Unlimited AI doubt-solver</li>
                  <li className="flex gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />Solution video editorials</li>
                  <li className="flex gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />Host mock interviews</li>
                </ul>
                <button
                  onClick={() => handleBuy(plan.id)}
                  disabled={!enabled || Boolean(busyPlan) || user?.role === 'Admin'}
                  className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                    isYearly
                      ? 'text-white bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 shadow-md shadow-indigo-500/25'
                      : 'text-white bg-zinc-800 hover:bg-zinc-700 border border-white/[0.08]'
                  }`}
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
                  {!isAuthenticated ? 'Sign in to buy' : user?.isPro ? 'Add more time' : `Get ${plan.name}`}
                </button>
              </div>
            );
          })}
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/40 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                <th className="px-4 sm:px-6 py-3 font-semibold">Feature</th>
                <th className="px-4 py-3 font-semibold text-center w-28">Free</th>
                <th className="px-4 py-3 font-semibold text-center w-28 text-indigo-300">Pro</th>
              </tr>
            </thead>
            <tbody>
              {FEATURES.map((f) => (
                <tr key={f.label} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-4 sm:px-6 py-3 text-zinc-300">{f.label}</td>
                  <td className="px-4 py-3 text-center"><Cell value={f.free} /></td>
                  <td className="px-4 py-3 text-center"><Cell value={f.pro} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <p className="text-center text-xs text-zinc-500">
          Payments are processed securely by Cashfree (UPI, cards, netbanking, wallets). Pro starts as soon as payment succeeds.
        </p>
      </main>
    </div>
  );
}
