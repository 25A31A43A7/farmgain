import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, QrCode, Search, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';

export function VerifyTokenPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [booking, setBooking] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { t, localizedName, formatCurrency } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();

  const lookupToken = async (tokenVal: string) => {
    const clean = tokenVal.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setBooking(null);
    try {
      const res = await api.get<{ booking: any }>(
        `/bookings/token/${encodeURIComponent(clean)}`
      );
      setBooking(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialToken) {
      lookupToken(initialToken);
    }
  }, [initialToken]);

  const handleMarkArrived = async () => {
    if (!booking) return;
    try {
      await api.post('/operator/weighbridge', {
        bookingId: booking.id,
        stage: 1,
        vehicleVerified: true,
      });
      await lookupToken(booking.bookingToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark arrival.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5 text-emerald-700">
          <QrCode className="h-6 w-6" />
          <h1 className="text-xl font-extrabold text-slate-900">
            FarmGain — {t.operator.verifyTokenTitle}
          </h1>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookupToken(tokenInput);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <input
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder={t.operator.enterToken}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
          >
            <Search className="h-4 w-4" />
            {t.operator.verifyBtn}
          </button>
        </form>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {booking && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase text-emerald-700">
                  Verified FarmGain Gate Pass
                </span>
                <h2 className="text-2xl font-extrabold text-slate-900">{booking.bookingToken}</h2>
              </div>
              <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
                {booking.status} • {booking.procurementStatus}
              </span>
            </div>

            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg bg-white p-3 border border-slate-100">
                <p className="text-xs text-slate-500">Farmer</p>
                <p className="font-bold">{booking.farmer?.user?.fullName}</p>
                <p className="text-xs text-slate-500">
                  {booking.farmer?.village}, {booking.farmer?.district}
                </p>
              </div>
              <div className="rounded-lg bg-white p-3 border border-slate-100">
                <p className="text-xs text-slate-500">Centre & Bay</p>
                <p className="font-bold">{localizedName(booking.centre)}</p>
                <p className="text-xs text-slate-500">
                  Bay #{booking.assignedBay || 1} • {booking.bookingDate} ({booking.slotWindow})
                </p>
              </div>
              <div className="rounded-lg bg-white p-3 border border-slate-100">
                <p className="text-xs text-slate-500">Commodity & Qty</p>
                <p className="font-bold">
                  {localizedName(booking.commodity)} — {booking.quantityQuintals} Qtl
                </p>
              </div>
              <div className="rounded-lg bg-white p-3 border border-slate-100">
                <p className="text-xs text-slate-500">Estimated Gross Payout</p>
                <p className="font-bold text-emerald-700">
                  {formatCurrency(booking.estimatedPayoutInr)}
                </p>
              </div>
            </div>

            {(user?.role === 'OPERATOR' || user?.role === 'ADMIN') && (
              <div className="flex flex-wrap gap-3 pt-1">
                {booking.procurementStatus === 'NOT_STARTED' &&
                  ['CONFIRMED', 'RESCHEDULED'].includes(booking.status) && (
                    <button
                      onClick={handleMarkArrived}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm Stage 1: Vehicle Arrival
                    </button>
                  )}
                <button
                  onClick={() => navigate('/operator')}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Open Weighbridge Queue
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
