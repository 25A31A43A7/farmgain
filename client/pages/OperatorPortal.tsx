import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  FileText,
  QrCode,
  RefreshCw,
  Scale,
  Send,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { api } from '../services/api';
import { generateReceiptPdf } from '../utils/formatters';

type OpTab = 'slots' | 'bookings' | 'weighbridge' | 'history' | 'notifications';

export function OperatorPortal() {
  const { user } = useAuth();
  const { t, localizedName, formatCurrency, formatNumber } = useLanguage();

  const [tab, setTab] = useState<OpTab>('slots');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [centre, setCentre] = useState<any>(null);
  const [slots, setSlots] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [proposals, setProposals] = useState<any[]>([]);
  const [wbHistory, setWbHistory] = useState<any[]>([]);
  const [notifData, setNotifData] = useState<{ notifications: any[]; stats: any }>({
    notifications: [],
    stats: {},
  });
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  // Centre status controls
  const [queueInput, setQueueInput] = useState(15);
  const [dailyCapInput, setDailyCapInput] = useState(1600);

  // Manual Proposal Modal
  const [proposalModalBooking, setProposalModalBooking] = useState<any>(null);
  const [proposalTargetSlotId, setProposalTargetSlotId] = useState('');
  const [proposalReason, setProposalReason] = useState('Depot congestion optimization');
  const [proposalType, setProposalType] = useState<'PREPONEMENT' | 'POSTPONEMENT'>('PREPONEMENT');

  // Direct SMS Modal
  const [smsBooking, setSmsBooking] = useState<any>(null);
  const [smsText, setSmsText] = useState('');

  // Weighbridge selected booking & form
  const [wbBooking, setWbBooking] = useState<any>(null);
  const [wbForm, setWbForm] = useState({
    grossWeightKg: 6500,
    moisturePct: 15.5,
    foreignMatterPct: 0.5,
    qualityGrade: 'FAQ',
    deductionPct: 0,
    qualityNotes: '',
    tareWeightKg: 2450,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, bRes, pRes, hRes, nRes] = await Promise.all([
        api.get<{ centre: any; slots: any[] }>(
          `/operator/centre?date=${encodeURIComponent(selectedDate)}`
        ),
        api.get<{ bookings: any[] }>('/operator/bookings'),
        api.get<{ proposals: any[] }>('/slots/rescheduling-history'),
        api.get<{ records: any[] }>('/operator/history'),
        api.get<{ notifications: any[]; stats: any }>('/notifications/history'),
      ]);
      setCentre(cRes.centre);
      setSlots(cRes.slots);
      setQueueInput(cRes.centre.estimatedQueueMinutes);
      setDailyCapInput(cRes.centre.dailyIntakeCapacityQtl);
      setBookings(bRes.bookings);
      setProposals(pRes.proposals);
      setWbHistory(hRes.records);
      setNotifData(nRes);

      if (wbBooking) {
        const refreshed = bRes.bookings.find((b) => b.id === wbBooking.id);
        if (refreshed) setWbBooking(refreshed);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load operator data.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedDate, wbBooking?.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateCentreStatus = async (operationalStatus: string) => {
    try {
      await api.put('/operator/centre-status', {
        operationalStatus,
        estimatedQueueMinutes: Number(queueInput),
        dailyIntakeCapacityQtl: Number(dailyCapInput),
      });
      setBanner({ type: 'success', text: `Centre updated to ${operationalStatus}.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    }
  };

  const handleSlotStatusChange = async (
    slot: any,
    status: 'AVAILABLE' | 'FULL' | 'MAINTENANCE'
  ) => {
    const confirmed = window.confirm(
      `Change slot ${slot.label} (${slot.date}) to ${status}?`
    );
    if (!confirmed) return;

    const autoProposeLater =
      status === 'MAINTENANCE' || status === 'FULL'
        ? window.confirm(
            'Do you also want to automatically propose later slots to any affected farmers?'
          )
        : false;

    try {
      const res = await api.put<{ triggeredProposalsCount: number }>(
        `/operator/slots/${slot.id}`,
        {
          status,
          autoProposeLater,
          maintenanceNote:
            status === 'MAINTENANCE' ? 'Weighbridge / bay maintenance scheduled' : null,
        }
      );
      setBanner({
        type: 'success',
        text: `Slot ${slot.label} marked ${status}. Rescheduling proposals triggered: ${res.triggeredProposalsCount}.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Slot update failed.' });
    }
  };

  const adjustSlotCapacity = async (slot: any, deltaVehicles: number) => {
    const nextMax = Math.max(slot.bookedVehicles, slot.maxVehicles + deltaVehicles);
    try {
      const res = await api.put<{ triggeredProposalsCount: number }>(
        `/operator/slots/${slot.id}`,
        {
          maxVehicles: nextMax,
          maxQuantityQtl: nextMax * 50,
          status: nextMax > slot.bookedVehicles ? 'AVAILABLE' : slot.status,
        }
      );
      setBanner({
        type: 'success',
        text: `Updated ${slot.label} capacity to ${nextMax} vehicles. Preponement proposals: ${res.triggeredProposalsCount}.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Capacity error.' });
    }
  };

  const scanEarlierPreponements = async () => {
    try {
      const res = await api.post<{ createdCount: number }>('/slots/run-preponement-check', {
        centreId: centre?.id,
        date: selectedDate,
        reason: 'Operator scanned and found earlier available weighbridge capacity',
      });
      setBanner({
        type: 'success',
        text: `Preponement scan complete: ${res.createdCount} earlier-slot proposal(s) sent.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Scan failed.' });
    }
  };

  const triggerSlotPostponement = async (slotId: string) => {
    const reason = window.prompt(
      'Enter postponement reason for affected farmers:',
      'Depot queue congestion / weighbridge maintenance'
    );
    if (!reason) return;
    try {
      const res = await api.post<{ createdCount: number }>('/operator/reschedule', {
        mode: 'POSTPONE_SLOT',
        slotId,
        reason,
      });
      setBanner({
        type: 'success',
        text: `Postponement proposals sent to ${res.createdCount} booking(s).`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Postpone failed.' });
    }
  };

  const submitManualProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposalModalBooking || !proposalTargetSlotId) return;
    if (!window.confirm('Confirm sending this slot rescheduling proposal and SMS alert?')) return;
    try {
      await api.post('/operator/reschedule', {
        bookingId: proposalModalBooking.id,
        proposedSlotId: proposalTargetSlotId,
        proposalType: proposalType,
        reason: proposalReason,
      });
      setProposalModalBooking(null);
      setBanner({ type: 'success', text: 'Rescheduling proposal & SMS sent to farmer.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Proposal failed.' });
    }
  };

  const sendDirectSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsBooking || !smsText.trim()) return;
    try {
      await api.post('/notifications/sms', {
        farmerId: smsBooking.farmerId,
        bookingId: smsBooking.id,
        eventType: 'OPERATOR_ADVISORY',
        message: smsText,
      });
      setSmsBooking(null);
      setSmsText('');
      setBanner({ type: 'success', text: 'Advisory notification dispatched & logged.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'SMS send failed.' });
    }
  };

  const runWeighbridgeStage = async (stage: number) => {
    if (!wbBooking) return;
    try {
      const payload: Record<string, unknown> = {
        bookingId: wbBooking.id,
        stage,
      };
      if (stage === 1) payload.vehicleVerified = true;
      if (stage === 2) payload.grossWeightKg = Number(wbForm.grossWeightKg);
      if (stage === 3) {
        payload.moisturePct = Number(wbForm.moisturePct);
        payload.foreignMatterPct = Number(wbForm.foreignMatterPct);
        payload.qualityGrade = wbForm.qualityGrade;
        payload.deductionPct = Number(wbForm.deductionPct);
        payload.qualityNotes = wbForm.qualityNotes;
      }
      if (stage === 4) payload.tareWeightKg = Number(wbForm.tareWeightKg);

      await api.post('/operator/weighbridge', payload);
      setBanner({ type: 'success', text: `Weighbridge Stage ${stage} recorded cleanly.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Weighbridge error.' });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-emerald-900 to-teal-800 p-6 text-white shadow-md">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">
            FarmGain • {t.operator.title}
          </p>
          <h1 className="text-2xl font-extrabold">
            {centre ? localizedName(centre) : user?.operatorCentreName || 'Procurement Depot'}
          </h1>
          <p className="text-xs text-emerald-100 mt-0.5">
            Operator: {user?.fullName} ({user?.operatorProfile?.employeeCode}) •{' '}
            {centre?.district}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/verify"
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25"
          >
            <QrCode className="h-4 w-4" />
            {t.nav.verifyQr}
          </Link>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400"
          >
            <RefreshCw className="h-4 w-4" />
            {t.common.refresh}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Centre Operational Status Strip */}
      {centre && (
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-4 items-end">
          <div>
            <p className="text-xs font-bold text-slate-500">{t.operator.dailyIntake}</p>
            <p className="text-lg font-extrabold text-emerald-700">
              {formatNumber(centre.currentIntakeQtl)} / {formatNumber(centre.dailyIntakeCapacityQtl)} Qtl
            </p>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              {t.operator.queueMinutes}
            </label>
            <input
              type="number"
              min="0"
              value={queueInput}
              onChange={(e) => setQueueInput(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Daily Intake Cap (Qtl)
            </label>
            <input
              type="number"
              min="100"
              value={dailyCapInput}
              onChange={(e) => setDailyCapInput(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['OPEN', 'CONGESTED', 'MAINTENANCE'] as const).map((st) => (
              <button
                key={st}
                onClick={() => updateCentreStatus(st)}
                className={`rounded-lg px-3 py-2 text-[11px] font-bold transition ${
                  centre.operationalStatus === st
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { key: 'slots', label: t.nav.slotCapacity, icon: CalendarClock },
            { key: 'bookings', label: `Bookings (${bookings.length})`, icon: Truck },
            { key: 'weighbridge', label: t.nav.weighbridge, icon: Scale },
            { key: 'history', label: 'Processing History', icon: FileText },
            { key: 'notifications', label: t.nav.notifications, icon: Bell },
          ] as Array<{ key: OpTab; label: string; icon: any }>
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === item.key
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-emerald-50'
            }`}
          >
            <item.icon className="h-4 w-4" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500">
          {t.common.loading}
        </div>
      ) : (
        <>
          {/* TAB 1: SMART SLOT & CAPACITY MANAGEMENT */}
          {tab === 'slots' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {t.operator.slotMgmtTitle}
                  </h2>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                  />
                </div>
                <button
                  onClick={scanEarlierPreponements}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t.operator.runPreponeCheck}
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {slots.map((slot) => (
                  <div
                    key={slot.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-extrabold text-slate-900">{slot.label}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          slot.status === 'AVAILABLE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : slot.status === 'MAINTENANCE'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {slot.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                      <div>
                        <p className="text-slate-500">Vehicles</p>
                        <p className="font-bold">
                          {slot.bookedVehicles} booked (+{slot.heldVehicles} held) / {slot.maxVehicles}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Quantity</p>
                        <p className="font-bold">
                          {slot.bookedQuantityQtl} (+{slot.heldQuantityQtl}) / {slot.maxQuantityQtl} Qtl
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => handleSlotStatusChange(slot, 'AVAILABLE')}
                        className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        {t.operator.markAvailable}
                      </button>
                      <button
                        onClick={() => handleSlotStatusChange(slot, 'FULL')}
                        className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                      >
                        {t.operator.markFull}
                      </button>
                      <button
                        onClick={() => handleSlotStatusChange(slot, 'MAINTENANCE')}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Wrench className="h-3 w-3" />
                        {t.operator.markMaintenance}
                      </button>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => adjustSlotCapacity(slot, 2)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-50"
                        >
                          +2 Vehicles
                        </button>
                        <button
                          onClick={() => adjustSlotCapacity(slot, -1)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-50"
                        >
                          -1
                        </button>
                      </div>
                      {slot.bookedVehicles > 0 && (
                        <button
                          onClick={() => triggerSlotPostponement(slot.id)}
                          className="text-[11px] font-bold text-amber-700 hover:underline"
                        >
                          Postpone Slot
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: SCHEDULED FARMERS & RESCHEDULING */}
          {tab === 'bookings' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {t.operator.bookingsQueueTitle}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Token</th>
                        <th className="py-2 pr-3">Farmer</th>
                        <th className="py-2 pr-3">Crop & Qty</th>
                        <th className="py-2 pr-3">Date & Slot</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bookings.map((b) => (
                        <tr key={b.id}>
                          <td className="py-3 pr-3 font-mono font-bold text-emerald-800">
                            {b.bookingToken}
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-bold text-slate-900">{b.farmer?.user?.fullName}</p>
                            <p className="text-[11px] text-slate-500">{b.farmer?.user?.mobile}</p>
                          </td>
                          <td className="py-3 pr-3">
                            {localizedName(b.commodity)} • {b.quantityQuintals} Qtl
                          </td>
                          <td className="py-3 pr-3">
                            {b.bookingDate} ({b.slotWindow})
                          </td>
                          <td className="py-3 pr-3">
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                              {b.status}
                            </span>
                            <span className="ml-1 text-[11px] text-slate-500">
                              / {b.procurementStatus}
                            </span>
                          </td>
                          <td className="py-3 flex flex-wrap gap-1.5">
                            {b.status !== 'CANCELLED' && b.status !== 'COMPLETED' && (
                              <button
                                onClick={() => {
                                  setWbBooking(b);
                                  setTab('weighbridge');
                                }}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                              >
                                Weighbridge
                              </button>
                            )}
                            {['CONFIRMED', 'RESCHEDULED'].includes(b.status) && (
                              <button
                                onClick={() => {
                                  setProposalModalBooking(b);
                                  const avail = slots.filter(
                                    (s) => s.id !== b.slotId && s.isAvailable
                                  );
                                  setProposalTargetSlotId(avail[0]?.id || '');
                                }}
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-800"
                              >
                                Propose Slot
                              </button>
                            )}
                            <button
                              onClick={() => setSmsBooking(b)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                            >
                              SMS
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Rescheduling Proposal Tracker */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                <h3 className="text-base font-extrabold text-slate-900">
                  {t.farmer.reschedulingHistory}
                </h3>
                {proposals.length === 0 ? (
                  <p className="text-xs text-slate-500">{t.common.noData}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3">Token</th>
                          <th className="py-2 pr-3">Farmer</th>
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">From → To</th>
                          <th className="py-2 pr-3">Reason</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {proposals.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2 pr-3 font-mono font-bold">
                              {p.booking?.bookingToken}
                            </td>
                            <td className="py-2 pr-3">{p.farmer?.user?.fullName}</td>
                            <td className="py-2 pr-3">{p.proposalType}</td>
                            <td className="py-2 pr-3">
                              {p.originalSlot?.label} → {p.proposedSlot?.label}
                            </td>
                            <td className="py-2 pr-3 text-slate-600">{p.reason}</td>
                            <td className="py-2 font-bold">{p.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: FIVE-STAGE WEIGHBRIDGE PROCESSING */}
          {tab === 'weighbridge' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 h-fit">
                <h3 className="text-sm font-extrabold text-slate-900">Select Active Booking</h3>
                {bookings
                  .filter((b) => b.status !== 'CANCELLED')
                  .map((b) => (
                    <button
                      key={b.id}
                      onClick={() => setWbBooking(b)}
                      className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                        wbBooking?.id === b.id
                          ? 'border-emerald-600 bg-emerald-50'
                          : 'border-slate-200 hover:border-emerald-300'
                      }`}
                    >
                      <div className="flex justify-between font-bold">
                        <span className="font-mono text-emerald-800">{b.bookingToken}</span>
                        <span>{b.procurementStatus}</span>
                      </div>
                      <p className="mt-1 text-slate-700">
                        {b.farmer?.user?.fullName} • {localizedName(b.commodity)} (
                        {b.quantityQuintals} Qtl)
                      </p>
                    </button>
                  ))}
              </div>

              <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
                {!wbBooking ? (
                  <p className="text-sm text-slate-500">
                    Select a booking on the left to run the 5-stage auditable weighbridge flow.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <h2 className="text-lg font-extrabold text-slate-900">
                          {t.operator.weighbridgeTitle} — {wbBooking.bookingToken}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {wbBooking.farmer?.user?.fullName} • {localizedName(wbBooking.commodity)}{' '}
                          (Max moisture: {wbBooking.commodity?.maxMoisturePct}%)
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                        Stage {wbBooking.weighbridgeRecord?.stage || 0} / 5 •{' '}
                        {wbBooking.procurementStatus}
                      </span>
                    </div>

                    {/* Stage 1 */}
                    <div className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{t.operator.stage1}</p>
                        <p className="text-xs text-slate-500">
                          {wbBooking.weighbridgeRecord?.arrivedAt
                            ? `Arrived at ${new Date(
                                wbBooking.weighbridgeRecord.arrivedAt
                              ).toLocaleTimeString()}`
                            : 'Verify booking token and vehicle at depot gate.'}
                        </p>
                      </div>
                      <button
                        disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 1)}
                        onClick={() => runWeighbridgeStage(1)}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        {wbBooking.weighbridgeRecord?.stage >= 1 ? 'Completed' : 'Verify Arrival'}
                      </button>
                    </div>

                    {/* Stage 2 */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <p className="text-sm font-bold text-slate-900">{t.operator.stage2}</p>
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="flex-1 min-w-[160px]">
                          <label className="block text-xs text-slate-600 mb-1">
                            {t.operator.grossKg}
                          </label>
                          <input
                            type="number"
                            value={
                              wbBooking.weighbridgeRecord?.grossWeightKg ?? wbForm.grossWeightKg
                            }
                            disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 2)}
                            onChange={(e) =>
                              setWbForm((f) => ({ ...f, grossWeightKg: Number(e.target.value) }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        <button
                          disabled={
                            !wbBooking.weighbridgeRecord ||
                            wbBooking.weighbridgeRecord.stage < 1 ||
                            wbBooking.weighbridgeRecord.stage >= 2
                          }
                          onClick={() => runWeighbridgeStage(2)}
                          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-500"
                        >
                          {wbBooking.weighbridgeRecord?.stage >= 2 ? 'Recorded' : 'Record Gross'}
                        </button>
                      </div>
                    </div>

                    {/* Stage 3 */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <p className="text-sm font-bold text-slate-900">{t.operator.stage3}</p>
                      <div className="grid gap-3 sm:grid-cols-4">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            {t.operator.moisturePct}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 3)}
                            value={wbBooking.weighbridgeRecord?.moisturePct ?? wbForm.moisturePct}
                            onChange={(e) =>
                              setWbForm((f) => ({ ...f, moisturePct: Number(e.target.value) }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            {t.operator.foreignMatterPct}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 3)}
                            value={
                              wbBooking.weighbridgeRecord?.foreignMatterPct ??
                              wbForm.foreignMatterPct
                            }
                            onChange={(e) =>
                              setWbForm((f) => ({
                                ...f,
                                foreignMatterPct: Number(e.target.value),
                              }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Grade</label>
                          <select
                            disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 3)}
                            value={wbBooking.weighbridgeRecord?.qualityGrade ?? wbForm.qualityGrade}
                            onChange={(e) =>
                              setWbForm((f) => ({ ...f, qualityGrade: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          >
                            <option value="FAQ">FAQ</option>
                            <option value="GRADE_A">Grade A</option>
                            <option value="BELOW_FAQ_DEDUCTED">Below FAQ (Deducted)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            {t.operator.deductionPct}
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 3)}
                            value={wbBooking.weighbridgeRecord?.deductionPct ?? wbForm.deductionPct}
                            onChange={(e) =>
                              setWbForm((f) => ({ ...f, deductionPct: Number(e.target.value) }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                      <button
                        disabled={
                          !wbBooking.weighbridgeRecord ||
                          wbBooking.weighbridgeRecord.stage < 2 ||
                          wbBooking.weighbridgeRecord.stage >= 3
                        }
                        onClick={() => runWeighbridgeStage(3)}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        {wbBooking.weighbridgeRecord?.stage >= 3
                          ? 'Quality Checked'
                          : 'Record Quality Check'}
                      </button>
                    </div>

                    {/* Stage 4 */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <p className="text-sm font-bold text-slate-900">{t.operator.stage4}</p>
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="flex-1 min-w-[160px]">
                          <label className="block text-xs text-slate-600 mb-1">
                            {t.operator.tareKg}
                          </label>
                          <input
                            type="number"
                            disabled={Boolean(wbBooking.weighbridgeRecord?.stage >= 4)}
                            value={wbBooking.weighbridgeRecord?.tareWeightKg ?? wbForm.tareWeightKg}
                            onChange={(e) =>
                              setWbForm((f) => ({ ...f, tareWeightKg: Number(e.target.value) }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        {wbBooking.weighbridgeRecord?.netWeightKg != null && (
                          <div className="rounded-xl bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800">
                            Net: {wbBooking.weighbridgeRecord.netWeightKg} kg (
                            {wbBooking.weighbridgeRecord.netQuantityQuintals} Qtl) → Payable:{' '}
                            {wbBooking.weighbridgeRecord.payableQuantityQuintals} Qtl
                          </div>
                        )}
                        <button
                          disabled={
                            !wbBooking.weighbridgeRecord ||
                            wbBooking.weighbridgeRecord.stage < 3 ||
                            wbBooking.weighbridgeRecord.stage >= 4
                          }
                          onClick={() => runWeighbridgeStage(4)}
                          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-500"
                        >
                          {wbBooking.weighbridgeRecord?.stage >= 4
                            ? 'Net Weight Calculated'
                            : 'Calculate Net Weight'}
                        </button>
                      </div>
                    </div>

                    {/* Stage 5 */}
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{t.operator.stage5}</p>
                          {wbBooking.transaction && (
                            <p className="text-xs font-semibold text-emerald-800 mt-1">
                              Receipt: {wbBooking.weighbridgeRecord.receiptNumber} • Final Payable:{' '}
                              {formatCurrency(wbBooking.transaction.finalPayableInr)} • Demo DBT:{' '}
                              {wbBooking.transaction.settlementReference} (
                              {wbBooking.transaction.settlementStatus})
                            </p>
                          )}
                        </div>
                        {!wbBooking.transaction ? (
                          <button
                            disabled={
                              !wbBooking.weighbridgeRecord ||
                              wbBooking.weighbridgeRecord.stage < 4
                            }
                            onClick={() => runWeighbridgeStage(5)}
                            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500"
                          >
                            Finalize & Issue Receipt
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              generateReceiptPdf({
                                receiptNumber: wbBooking.weighbridgeRecord.receiptNumber,
                                bookingToken: wbBooking.bookingToken,
                                farmerName: wbBooking.farmer?.user?.fullName || 'Farmer',
                                centreName: centre?.nameEn || 'Depot',
                                commodityName: wbBooking.commodity?.nameEn || 'Crop',
                                grossWeightKg: wbBooking.weighbridgeRecord.grossWeightKg,
                                tareWeightKg: wbBooking.weighbridgeRecord.tareWeightKg,
                                netWeightKg: wbBooking.weighbridgeRecord.netWeightKg,
                                netQuantityQuintals:
                                  wbBooking.weighbridgeRecord.netQuantityQuintals,
                                moisturePct: wbBooking.weighbridgeRecord.moisturePct,
                                deductionPct: wbBooking.weighbridgeRecord.deductionPct || 0,
                                payableQuantityQuintals:
                                  wbBooking.weighbridgeRecord.payableQuantityQuintals,
                                finalPayableInr: wbBooking.weighbridgeRecord.finalPayableInr,
                                settlementReference: wbBooking.transaction.settlementReference,
                                settlementStatus: wbBooking.transaction.settlementStatus,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
                          >
                            <FileText className="h-4 w-4" />
                            {t.common.downloadPdf}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PROCESSING HISTORY */}
          {tab === 'history' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-extrabold text-slate-900">
                Weighbridge & Procurement History
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Token</th>
                      <th className="py-2 pr-3">Farmer</th>
                      <th className="py-2 pr-3">Stage</th>
                      <th className="py-2 pr-3">Net Qty</th>
                      <th className="py-2 pr-3">Moisture</th>
                      <th className="py-2 pr-3">Final Payable</th>
                      <th className="py-2">Receipt / Demo DBT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {wbHistory.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-mono font-bold">
                          {r.booking?.bookingToken}
                        </td>
                        <td className="py-2.5 pr-3">{r.booking?.farmer?.user?.fullName}</td>
                        <td className="py-2.5 pr-3">{r.stage} / 5</td>
                        <td className="py-2.5 pr-3">
                          {r.netQuantityQuintals != null ? `${r.netQuantityQuintals} Qtl` : '-'}
                        </td>
                        <td className="py-2.5 pr-3">
                          {r.moisturePct != null ? `${r.moisturePct}%` : '-'}
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-emerald-700">
                          {r.finalPayableInr != null ? formatCurrency(r.finalPayableInr) : '-'}
                        </td>
                        <td className="py-2.5">
                          {r.receiptNumber
                            ? `${r.receiptNumber} (${r.transaction?.settlementStatus})`
                            : 'In progress'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: NOTIFICATION MONITORING */}
          {tab === 'notifications' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                {Object.entries(notifData.stats || {}).map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl border border-slate-200 bg-white p-4 text-center"
                  >
                    <p className="text-[11px] font-bold uppercase text-slate-500">{k}</p>
                    <p className="text-xl font-extrabold text-slate-900">{String(v)}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                {notifData.notifications.map((n) => (
                  <div
                    key={n.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <span className="font-bold text-slate-900">
                        {n.farmer?.user?.fullName} ({n.booking?.bookingToken || '-'})
                      </span>
                      <p className="text-slate-600">{n.localizedMessage}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold">
                        {n.deliveryStatus} ({n.provider})
                      </span>
                      {n.deliveryStatus === 'FAILED' && (
                        <button
                          onClick={async () => {
                            await api.post(`/notifications/${n.id}/retry`, {});
                            loadAll();
                          }}
                          className="rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Propose Slot Modal */}
      {proposalModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={submitManualProposal}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-extrabold text-slate-900">
              Propose Slot Change ({proposalModalBooking.bookingToken})
            </h3>
            <div>
              <label className="block text-xs font-bold mb-1">Proposal Type</label>
              <select
                value={proposalType}
                onChange={(e) =>
                  setProposalType(e.target.value as 'PREPONEMENT' | 'POSTPONEMENT')
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PREPONEMENT">Preponement (Earlier Slot)</option>
                <option value="POSTPONEMENT">Postponement (Later Slot)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Target Available Slot</label>
              <select
                required
                value={proposalTargetSlotId}
                onChange={(e) => setProposalTargetSlotId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {slots
                  .filter((s) => s.id !== proposalModalBooking.slotId && s.isAvailable)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.remainingVehicles} vehicles / {s.remainingQuantityQtl} Qtl free)
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Change Reason</label>
              <input
                required
                value={proposalReason}
                onChange={(e) => setProposalReason(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProposalModalBooking(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                Send Proposal & SMS
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct SMS Modal */}
      {smsBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={sendDirectSms}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-extrabold text-slate-900">
              {t.operator.sendAlertTitle} — {smsBooking.bookingToken}
            </h3>
            <textarea
              required
              rows={3}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="Enter advisory message (e.g. Gate 2 open for weighbridge Bay #1)..."
              className="w-full rounded-xl border border-slate-300 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSmsBooking(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                <Send className="h-3.5 w-3.5" />
                Send Notification
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
