import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  MapPin,
  QrCode,
  RefreshCw,
  Settings,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { api } from '../services/api';
import { ProcurementMap } from '../components/ProcurementMap';
import { GatePassModal, type GatePassBooking } from '../components/GatePassModal';
import {
  convertQuantityToQuintals,
  generateReceiptPdf,
  type CropUnit,
} from '../utils/formatters';
import { LANGUAGE_OPTIONS, type LanguageCode } from '../translations';

type TabKey = 'overview' | 'calculator' | 'discover' | 'alerts' | 'notifications' | 'profile';

const REGION_PRESETS = [
  { label: 'Kadiyam / Rajahmundry', lat: 16.917, lng: 81.825 },
  { label: 'Vijayawada', lat: 16.5062, lng: 80.648 },
  { label: 'Guntur', lat: 16.3067, lng: 80.4365 },
  { label: 'Tirupati', lat: 13.6288, lng: 79.4192 },
];

export function FarmerPortal() {
  const { user, refreshUser } = useAuth();
  const { t, language, setLanguage, localizedName, formatCurrency, formatNumber } = useLanguage();

  const [tab, setTab] = useState<TabKey>('overview');
  const [commodities, setCommodities] = useState<any[]>([]);
  const [centres, setCentres] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [proposalsHistory, setProposalsHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Calculator & Booking State
  const [selectedCommodityId, setSelectedCommodityId] = useState<string>('');
  const [qtyInput, setQtyInput] = useState<number>(50);
  const [unitInput, setUnitInput] = useState<CropUnit>('QUINTAL');
  const [bagWeightKg, setBagWeightKg] = useState<number>(50);
  const [maundWeightKg, setMaundWeightKg] = useState<number>(40);

  // Discovery & Slot Booking State
  const [userLat, setUserLat] = useState<number | null>(
    user?.farmerProfile?.latitude ?? 16.917
  );
  const [userLng, setUserLng] = useState<number | null>(
    user?.farmerProfile?.longitude ?? 81.825
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [centreTypeFilter, setCentreTypeFilter] = useState('ALL');
  const [selectedCentreId, setSelectedCentreId] = useState<string>('');
  const [bookingDate, setBookingDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [centreSlots, setCentreSlots] = useState<any[]>([]);
  const [alternatives, setAlternatives] = useState<any[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [smsConsent, setSmsConsent] = useState(true);
  const [arrivalNotes, setArrivalNotes] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  // Modals
  const [activeGatePass, setActiveGatePass] = useState<GatePassBooking | null>(null);
  const [manualBookingId, setManualBookingId] = useState<string>('');
  const [manualSlots, setManualSlots] = useState<any[]>([]);
  const [manualTargetSlotId, setManualTargetSlotId] = useState<string>('');

  // Profile & Preference Form
  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    preferredLanguage: (user?.preferredLanguage || language) as LanguageCode,
    village: user?.farmerProfile?.village || '',
    mandal: user?.farmerProfile?.mandal || '',
    district: user?.farmerProfile?.district || '',
    state: user?.farmerProfile?.state || 'Andhra Pradesh',
    landholdingAcres: String(user?.farmerProfile?.landholdingAcres ?? ''),
    vehicleType: user?.farmerProfile?.vehicleType || 'TRACTOR',
    vehicleNumber: user?.farmerProfile?.vehicleNumber || '',
  });
  const [prefForm, setPrefForm] = useState({
    autoRescheduleEnabled: user?.farmerProfile?.preference?.autoRescheduleEnabled ?? false,
    allowPreponement: user?.farmerProfile?.preference?.allowPreponement ?? true,
    allowPostponement: user?.farmerProfile?.preference?.allowPostponement ?? false,
    maxShiftHours: user?.farmerProfile?.preference?.maxShiftHours ?? 4,
    smsNotificationsEnabled: user?.farmerProfile?.preference?.smsNotificationsEnabled ?? true,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [commRes, bookRes, notifRes, histRes] = await Promise.all([
        api.get<{ commodities: any[] }>('/commodities'),
        api.get<{ bookings: any[] }>('/farmers/bookings'),
        api.get<{ notifications: any[]; unreadCount: number }>('/farmers/notifications'),
        api.get<{ proposals: any[] }>('/slots/rescheduling-history'),
      ]);
      setCommodities(commRes.commodities);
      if (commRes.commodities.length > 0 && !selectedCommodityId) {
        setSelectedCommodityId(commRes.commodities[0].id);
      }
      setBookings(bookRes.bookings);
      setNotifications(notifRes.notifications);
      setUnreadCount(notifRes.unreadCount);
      setProposalsHistory(histRes.proposals);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load farmer data.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedCommodityId]);

  const loadCentres = useCallback(async () => {
    const selectedCommodity = commodities.find((c) => c.id === selectedCommodityId);
    const params = new URLSearchParams();
    if (userLat !== null && userLng !== null) {
      params.set('lat', String(userLat));
      params.set('lng', String(userLng));
    }
    if (selectedCommodity) params.set('commodityCode', selectedCommodity.code);
    if (bookingDate) params.set('date', bookingDate);
    if (searchTerm) params.set('search', searchTerm);
    if (centreTypeFilter !== 'ALL') params.set('centreType', centreTypeFilter);

    const res = await api.get<{ centres: any[] }>(`/centres?${params.toString()}`);
    setCentres(res.centres);
    if (res.centres.length > 0 && !selectedCentreId) {
      setSelectedCentreId(res.centres[0].id);
    }
  }, [
    commodities,
    selectedCommodityId,
    userLat,
    userLng,
    bookingDate,
    searchTerm,
    centreTypeFilter,
    selectedCentreId,
  ]);

  const loadCentreAvailability = useCallback(async () => {
    if (!selectedCentreId) return;
    try {
      const res = await api.get<{ slots: any[]; alternatives: any[] }>(
        `/centres/${selectedCentreId}/availability?date=${encodeURIComponent(bookingDate)}`
      );
      setCentreSlots(res.slots);
      setAlternatives(res.alternatives);
      const firstAvail = res.slots.find((s) => s.isAvailable);
      setSelectedSlotId(firstAvail ? firstAvail.id : '');
    } catch {
      setCentreSlots([]);
    }
  }, [selectedCentreId, bookingDate]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadCentres();
  }, [loadCentres]);

  useEffect(() => {
    loadCentreAvailability();
  }, [loadCentreAvailability]);

  const selectedCommodity = useMemo(
    () => commodities.find((c) => c.id === selectedCommodityId) || commodities[0],
    [commodities, selectedCommodityId]
  );

  const convertedQuintals = useMemo(
    () => convertQuantityToQuintals(qtyInput, unitInput, bagWeightKg, maundWeightKg),
    [qtyInput, unitInput, bagWeightKg, maundWeightKg]
  );

  const sampleMspRate = selectedCommodity?.currentMsp?.mspPerQuintal ?? 0;
  const estimatedPayout = Math.round(convertedQuintals * sampleMspRate * 100) / 100;

  const pendingProposals = useMemo(
    () => proposalsHistory.filter((p) => p.status === 'PENDING'),
    [proposalsHistory]
  );

  const activeBookingsList = useMemo(
    () =>
      bookings.filter((b) =>
        ['PENDING', 'CONFIRMED', 'RESCHEDULED', 'ARRIVED', 'PROCESSING'].includes(b.status)
      ),
    [bookings]
  );

  const completedBookingsList = useMemo(
    () => bookings.filter((b) => b.status === 'COMPLETED'),
    [bookings]
  );

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setBanner({ type: 'error', text: 'GPS unavailable. Please choose a region preset.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLat(pos.coords.latitude);
        setUserLng(pos.coords.longitude);
        setBanner({ type: 'success', text: 'Updated distance calculations using your GPS.' });
      },
      () => {
        setBanner({
          type: 'error',
          text: 'GPS permission denied. Using manual region selection.',
        });
      }
    );
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCentreId || !selectedSlotId || !selectedCommodity) {
      setBanner({ type: 'error', text: 'Please choose a centre, commodity, and available slot.' });
      return;
    }
    setBookingSubmitting(true);
    setBanner(null);
    try {
      const res = await api.post<{ booking: GatePassBooking; notification: any }>('/bookings', {
        centreId: selectedCentreId,
        slotId: selectedSlotId,
        commodityId: selectedCommodity.id,
        enteredQty: qtyInput,
        enteredUnit: unitInput,
        bagWeightKg,
        maundWeightKg,
        arrivalNotes: arrivalNotes || undefined,
        smsConsent,
      });
      setActiveGatePass(res.booking);
      setBanner({
        type: 'success',
        text: `Booking confirmed! Token ${res.booking.bookingToken}. Notification status: ${
          res.notification?.deliveryStatus || 'SIMULATED'
        }.`,
      });
      await Promise.all([loadAll(), loadCentreAvailability(), loadCentres()]);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Booking failed.',
      });
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (!window.confirm('Cancel this booking? Capacity will be released immediately.')) return;
    try {
      const res = await api.put<{ preponementProposals: any[] }>(
        `/bookings/${bookingId}/cancel`,
        {}
      );
      setBanner({
        type: 'success',
        text: `Booking cancelled. Smart engine checked earlier slots (${res.preponementProposals.length} proposal(s) triggered).`,
      });
      await Promise.all([loadAll(), loadCentreAvailability(), loadCentres()]);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Cancel failed.' });
    }
  };

  const handleProposalAction = async (proposalId: string, action: 'accept' | 'decline') => {
    try {
      await api.post(`/slots/proposals/${proposalId}/${action}`, {});
      setBanner({
        type: 'success',
        text:
          action === 'accept'
            ? 'New slot confirmed safely in database transaction!'
            : 'Proposal declined; original slot preserved.',
      });
      await Promise.all([loadAll(), loadCentreAvailability(), loadCentres()]);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update proposal.',
      });
    }
  };

  const openManualReschedule = async (booking: any) => {
    setManualBookingId(booking.id);
    const res = await api.get<{ slots: any[] }>(
      `/slots/availability?centreId=${booking.centreId}&date=${booking.bookingDate}`
    );
    const eligible = res.slots.filter(
      (s) => s.id !== booking.slotId && s.isAvailable && s.remainingQuantityQtl >= booking.quantityQuintals
    );
    setManualSlots(eligible);
    setManualTargetSlotId(eligible[0]?.id || '');
  };

  const submitManualReschedule = async () => {
    if (!manualBookingId || !manualTargetSlotId) return;
    try {
      await api.post(`/bookings/${manualBookingId}/request-reschedule`, {
        targetSlotId: manualTargetSlotId,
        reason: 'Farmer manual slot rescheduling request',
      });
      setManualBookingId('');
      setBanner({
        type: 'success',
        text: 'Manual slot rescheduling proposal created with temporary hold. Review and Accept below.',
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Request failed.' });
    }
  };

  const savePreferences = async (nextPref = prefForm) => {
    try {
      await api.put('/farmers/profile', { preferences: nextPref });
      setPrefForm(nextPref);
      await refreshUser();
      setBanner({ type: 'success', text: 'Rescheduling preferences saved.' });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/farmers/profile', {
        ...profileForm,
        landholdingAcres: profileForm.landholdingAcres
          ? Number(profileForm.landholdingAcres)
          : null,
      });
      setLanguage(profileForm.preferredLanguage);
      await refreshUser();
      setBanner({ type: 'success', text: 'Farmer profile updated.' });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    }
  };

  const markAllRead = async () => {
    await api.put('/farmers/notifications/read-all', {});
    await loadAll();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-emerald-800 to-emerald-700 p-6 text-white shadow-md">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">
            FarmGain • {t.farmer.welcome}
          </p>
          <h1 className="text-2xl font-extrabold">{user?.fullName}</h1>
          <p className="text-xs text-emerald-100 mt-0.5">
            {user?.farmerProfile?.village}, {user?.farmerProfile?.mandal},{' '}
            {user?.farmerProfile?.district} • {user?.farmerProfile?.vehicleType}{' '}
            {user?.farmerProfile?.vehicleNumber || ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="rounded-xl bg-white/10 px-4 py-2 text-center">
            <p className="text-lg font-extrabold">{activeBookingsList.length}</p>
            <p className="text-[11px] text-emerald-100">{t.farmer.activeBookings}</p>
          </div>
          <div className="rounded-xl bg-amber-400/20 px-4 py-2 text-center">
            <p className="text-lg font-extrabold text-amber-200">{pendingProposals.length}</p>
            <p className="text-[11px] text-emerald-100">{t.farmer.pendingProposals}</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-2 text-center">
            <p className="text-lg font-extrabold">{unreadCount}</p>
            <p className="text-[11px] text-emerald-100">{t.farmer.unreadAlerts}</p>
          </div>
        </div>
      </div>

      {/* Pending Preponement / Postponement Alert Banner */}
      {pendingProposals.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <p className="text-sm font-bold">
                {pendingProposals.length} Smart Slot Alert(s) waiting for your response!
              </p>
              <p className="text-xs text-amber-800">
                {pendingProposals[0].proposalType}: {pendingProposals[0].originalSlot?.label} →{' '}
                <strong>{pendingProposals[0].proposedSlot?.label}</strong> (
                {pendingProposals[0].reason})
              </p>
            </div>
          </div>
          <button
            onClick={() => setTab('alerts')}
            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            Review in {t.nav.smartAlerts}
          </button>
        </div>
      )}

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

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { key: 'overview', label: t.nav.dashboard, icon: QrCode },
            { key: 'calculator', label: t.nav.mspCalculator, icon: Calculator },
            { key: 'discover', label: t.nav.discoverBook, icon: MapPin },
            {
              key: 'alerts',
              label: `${t.nav.smartAlerts}${pendingProposals.length ? ` (${pendingProposals.length})` : ''}`,
              icon: CalendarClock,
            },
            {
              key: 'notifications',
              label: `${t.nav.notifications}${unreadCount ? ` (${unreadCount})` : ''}`,
              icon: Bell,
            },
            { key: 'profile', label: t.nav.profile, icon: UserIcon },
          ] as Array<{ key: TabKey; label: string; icon: any }>
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === item.key
                ? 'bg-emerald-600 text-white shadow-sm'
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
          {/* TAB 1: OVERVIEW & BOOKINGS */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">{t.farmer.activeBookings}</p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                    {activeBookingsList.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">{t.farmer.completedDeliveries}</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">
                    {completedBookingsList.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">{t.farmer.pendingProposals}</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-600">
                    {pendingProposals.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">Quick Action</p>
                  <button
                    onClick={() => setTab('discover')}
                    className="mt-2 w-full rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    + {t.farmer.bookSlotTitle}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-slate-900">My Bookings & Gate Passes</h2>
                  <button
                    onClick={loadAll}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t.common.refresh}
                  </button>
                </div>

                {bookings.length === 0 ? (
                  <p className="text-sm text-slate-500">{t.common.noData}</p>
                ) : (
                  <div className="space-y-3">
                    {bookings.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-4 md:flex-row md:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-extrabold text-emerald-800">
                              {b.bookingToken}
                            </span>
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              {b.status}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              Weighbridge: {b.procurementStatus}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-900">
                            {localizedName(b.centre)} • {localizedName(b.commodity)} (
                            {formatNumber(b.quantityQuintals)} {t.common.quintals})
                          </p>
                          <p className="text-xs text-slate-500">
                            {b.bookingDate} • {b.slotWindow} • Bay #{b.assignedBay || 1} •{' '}
                            {t.farmer.estimatedPayout}: {formatCurrency(b.estimatedPayoutInr)}
                          </p>
                          {b.transaction && (
                            <p className="text-xs font-semibold text-emerald-700">
                              Demo DBT: {b.transaction.settlementReference} (
                              {b.transaction.settlementStatus}) — Final:{' '}
                              {formatCurrency(b.transaction.finalPayableInr)}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setActiveGatePass(b)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            {t.common.viewPass}
                          </button>

                          {['CONFIRMED', 'RESCHEDULED'].includes(b.status) && (
                            <>
                              <button
                                onClick={() => openManualReschedule(b)}
                                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
                              >
                                {t.farmer.manualReschedule}
                              </button>
                              <button
                                onClick={() => handleCancelBooking(b.id)}
                                className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                              >
                                {t.common.cancel}
                              </button>
                            </>
                          )}

                          {b.weighbridgeRecord?.receiptNumber && b.transaction && (
                            <button
                              onClick={() =>
                                generateReceiptPdf({
                                  receiptNumber: b.weighbridgeRecord.receiptNumber,
                                  bookingToken: b.bookingToken,
                                  farmerName: user?.fullName || 'Farmer',
                                  centreName: b.centre.nameEn,
                                  commodityName: b.commodity.nameEn,
                                  grossWeightKg: b.weighbridgeRecord.grossWeightKg,
                                  tareWeightKg: b.weighbridgeRecord.tareWeightKg,
                                  netWeightKg: b.weighbridgeRecord.netWeightKg,
                                  netQuantityQuintals: b.weighbridgeRecord.netQuantityQuintals,
                                  moisturePct: b.weighbridgeRecord.moisturePct,
                                  deductionPct: b.weighbridgeRecord.deductionPct || 0,
                                  payableQuantityQuintals:
                                    b.weighbridgeRecord.payableQuantityQuintals,
                                  finalPayableInr: b.weighbridgeRecord.finalPayableInr,
                                  settlementReference: b.transaction.settlementReference,
                                  settlementStatus: b.transaction.settlementStatus,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              {t.common.viewReceipt}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: COMMODITY & MSP CALCULATOR */}
          {tab === 'calculator' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-slate-900">{t.farmer.mspTitle}</h2>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    {t.common.demoOnly}
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t.farmer.selectCrop}
                    </label>
                    <select
                      value={selectedCommodityId}
                      onChange={(e) => {
                        setSelectedCommodityId(e.target.value);
                        const found = commodities.find((c) => c.id === e.target.value);
                        if (found) {
                          setBagWeightKg(found.bagWeightKg);
                          setMaundWeightKg(found.maundWeightKg);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-600 focus:outline-none"
                    >
                      {commodities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {localizedName(c)} — ₹{c.currentMsp?.mspPerQuintal ?? 0}/Qtl ({c.activeSeason})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t.farmer.enterQuantity}
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={qtyInput}
                      onChange={(e) => setQtyInput(Math.max(0, Number(e.target.value)))}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t.farmer.selectUnit}
                    </label>
                    <select
                      value={unitInput}
                      onChange={(e) => setUnitInput(e.target.value as CropUnit)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="QUINTAL">Quintals (100 kg)</option>
                      <option value="KG">Kilograms (kg)</option>
                      <option value="TONNE">Metric Tonnes (1000 kg)</option>
                      <option value="BAG">Bags (Configurable kg)</option>
                      <option value="MAUND">Maunds (Configurable kg)</option>
                    </select>
                  </div>

                  {unitInput === 'BAG' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t.farmer.bagWeight}
                      </label>
                      <input
                        type="number"
                        min="10"
                        max="100"
                        value={bagWeightKg}
                        onChange={(e) => setBagWeightKg(Number(e.target.value) || 50)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  )}

                  {unitInput === 'MAUND' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t.farmer.maundWeight}
                      </label>
                      <input
                        type="number"
                        min="10"
                        max="100"
                        value={maundWeightKg}
                        onChange={(e) => setMaundWeightKg(Number(e.target.value) || 40)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>

                {selectedCommodity && (
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5 border border-slate-100">
                    <p>
                      <strong>{t.farmer.maxMoisture}:</strong> {selectedCommodity.maxMoisturePct}%
                    </p>
                    <p>
                      <strong>{t.farmer.qualityNorms}:</strong>{' '}
                      {selectedCommodity.qualityRequirements}
                    </p>
                    <p>
                      <strong>Data Source:</strong> {selectedCommodity.dataSource} (
                      {selectedCommodity.verificationStatus})
                    </p>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 shadow-sm flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-emerald-800">
                    Payout Summary (Sample Estimate)
                  </h3>
                  <div className="space-y-3 rounded-xl bg-white p-4 border border-emerald-100">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Entered Quantity</span>
                      <span className="font-bold">
                        {formatNumber(qtyInput)} {unitInput}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">{t.farmer.convertedQty}</span>
                      <span className="font-bold text-emerald-700">
                        {formatNumber(convertedQuintals)} {t.common.quintals}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">{t.farmer.applicableMsp}</span>
                      <span className="font-bold">{formatCurrency(sampleMspRate)} / Qtl</span>
                    </div>
                    <div className="border-t border-slate-100 pt-3 flex justify-between items-center">
                      <span className="text-sm font-bold text-slate-900">
                        {t.farmer.estimatedPayout}
                      </span>
                      <span className="text-2xl font-extrabold text-emerald-700">
                        {formatCurrency(estimatedPayout)}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    {t.farmer.mspEstimateNote}
                  </p>
                </div>

                <button
                  onClick={() => setTab('discover')}
                  className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  Book Procurement Slot with {formatNumber(convertedQuintals)} Qtl →
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: CENTRE DISCOVERY & SMART BOOKING */}
          {tab === 'discover' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {t.farmer.discoveryTitle}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={handleUseGps}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      {t.farmer.useGps}
                    </button>
                    <select
                      onChange={(e) => {
                        const p = REGION_PRESETS[Number(e.target.value)];
                        if (p) {
                          setUserLat(p.lat);
                          setUserLng(p.lng);
                        }
                      }}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
                    >
                      <option value="">{t.farmer.manualLocation}</option>
                      {REGION_PRESETS.map((p, i) => (
                        <option key={p.label} value={i}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t.farmer.searchCentres}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                  <select
                    value={centreTypeFilter}
                    onChange={(e) => setCentreTypeFilter(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  >
                    <option value="ALL">{t.farmer.allTypes}</option>
                    <option value="APMC">APMC</option>
                    <option value="PACS">PACS</option>
                    <option value="RBK">RBK</option>
                    <option value="OTHER">Other Authorized</option>
                  </select>
                  <input
                    type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <ProcurementMap
                  centres={centres}
                  selectedCentreId={selectedCentreId}
                  userLat={userLat}
                  userLng={userLng}
                  onSelectCentre={(id) => setSelectedCentreId(id)}
                  heightClass="h-80"
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                {/* Centre Cards */}
                <div className="lg:col-span-6 space-y-3">
                  {centres.map((c, idx) => (
                    <div
                      key={c.id}
                      onClick={() => setSelectedCentreId(c.id)}
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        selectedCentreId === c.id
                          ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 bg-white hover:border-emerald-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            {idx === 0 && (
                              <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                                ★ {t.farmer.recommendedBadge}
                              </span>
                            )}
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {c.centreType}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                c.operationalStatus === 'OPEN'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {c.operationalStatus}
                            </span>
                          </div>
                          <h4 className="mt-1.5 text-base font-bold text-slate-900">
                            {localizedName(c)}
                          </h4>
                          <p className="text-xs text-slate-500">{c.address}</p>
                        </div>
                        {c.distanceKm != null && (
                          <span className="text-xs font-extrabold text-emerald-700 shrink-0">
                            {c.distanceKm} {t.farmer.distanceAway}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                        <span>
                          {t.farmer.estQueue}: <strong>~{c.estimatedQueueMinutes}m</strong>
                        </span>
                        <span>
                          {t.farmer.openSlots}: <strong>{c.availableSlotsCount}</strong>
                        </span>
                        <span>
                          Cap: <strong>{c.remainingDailyQtl} Qtl</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Slot Reservation Form */}
                <form
                  onSubmit={handleCreateBooking}
                  className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 h-fit"
                >
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {t.farmer.bookSlotTitle}
                  </h3>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t.farmer.selectCrop}
                      </label>
                      <select
                        value={selectedCommodityId}
                        onChange={(e) => setSelectedCommodityId(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                      >
                        {commodities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {localizedName(c)} (₹{c.currentMsp?.mspPerQuintal}/Qtl)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t.common.quantity} ({unitInput} = {formatNumber(convertedQuintals)} Qtl)
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          value={qtyInput}
                          onChange={(e) => setQtyInput(Math.max(0, Number(e.target.value)))}
                          className="w-24 rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                        />
                        <select
                          value={unitInput}
                          onChange={(e) => setUnitInput(e.target.value as CropUnit)}
                          className="flex-1 rounded-xl border border-slate-300 px-2 py-2 text-xs font-semibold"
                        >
                          <option value="QUINTAL">Quintal</option>
                          <option value="KG">Kg</option>
                          <option value="TONNE">Tonne</option>
                          <option value="BAG">Bags ({bagWeightKg}kg)</option>
                          <option value="MAUND">Maunds ({maundWeightKg}kg)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-2">
                      {t.farmer.chooseWindow} ({bookingDate})
                    </label>
                    {centreSlots.length === 0 ? (
                      <p className="text-xs text-slate-500">No slots configured for this date.</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {centreSlots.map((slot) => {
                          const canFit =
                            slot.isAvailable && slot.remainingQuantityQtl >= convertedQuintals;
                          return (
                            <button
                              type="button"
                              key={slot.id}
                              disabled={!canFit}
                              onClick={() => setSelectedSlotId(slot.id)}
                              className={`rounded-xl border p-3 text-left transition ${
                                selectedSlotId === slot.id
                                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20'
                                  : canFit
                                    ? 'border-slate-200 hover:border-emerald-300'
                                    : 'border-slate-100 bg-slate-50 opacity-60 cursor-not-allowed'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-extrabold text-slate-900">
                                  {slot.label}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    canFit
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {slot.status}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-500">
                                {slot.remainingVehicles} vehicles • {slot.remainingQuantityQtl} Qtl left
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {alternatives.length > 0 && centreSlots.every((s) => !s.isAvailable) && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1.5">
                      <p className="text-xs font-bold text-amber-900">
                        Selected centre has no open slots — Recommended Alternatives:
                      </p>
                      {alternatives.map((alt) => (
                        <button
                          type="button"
                          key={alt.id}
                          onClick={() => setSelectedCentreId(alt.id)}
                          className="block w-full rounded-lg bg-white px-3 py-1.5 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          Switch to {localizedName(alt)} ({alt.availableSlotsCount} open slots)
                        </button>
                      ))}
                    </div>
                  )}

                  <input
                    value={arrivalNotes}
                    onChange={(e) => setArrivalNotes(e.target.value)}
                    placeholder="Optional arrival notes (e.g. 120 paddy bags on tractor)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />

                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={smsConsent}
                      onChange={(e) => setSmsConsent(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>{t.farmer.smsConsent}</span>
                  </label>

                  <div className="rounded-xl bg-emerald-50 p-3 flex items-center justify-between text-xs">
                    <span className="font-semibold text-emerald-900">
                      {t.farmer.estimatedPayout} ({t.common.demoOnly})
                    </span>
                    <span className="text-base font-extrabold text-emerald-700">
                      {formatCurrency(estimatedPayout)}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={bookingSubmitting || !selectedSlotId}
                    className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {bookingSubmitting ? t.common.loading : t.farmer.confirmBooking}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 4: SMART SLOT ALERTS & RESCHEDULING */}
          {tab === 'alerts' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                  <h2 className="text-lg font-extrabold text-slate-900">{t.farmer.alertsTitle}</h2>

                  {pendingProposals.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No active rescheduling proposals right now.
                    </p>
                  ) : (
                    pendingProposals.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-amber-600 px-3 py-0.5 text-xs font-bold text-white">
                            {p.proposalType}
                          </span>
                          <span className="text-xs font-semibold text-slate-600">
                            <Clock className="inline h-3.5 w-3.5 mr-1" />
                            {t.farmer.proposalExpires}:{' '}
                            {new Date(p.expiresAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          Token {p.booking?.bookingToken} • {localizedName(p.centre)}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-sm">
                          <span className="rounded-lg bg-white px-3 py-1.5 border border-slate-200 line-through text-slate-500">
                            Original: {p.originalSlot?.label}
                          </span>
                          <span className="font-bold text-emerald-700">→</span>
                          <span className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white">
                            Proposed: {p.proposedSlot?.label} ({p.proposedSlot?.date})
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">
                          <strong>Reason:</strong> {p.reason}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            onClick={() => handleProposalAction(p.id, 'accept')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-4 w-4" />
                            {t.farmer.acceptNewSlot}
                          </button>
                          <button
                            onClick={() => handleProposalAction(p.id, 'decline')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <X className="h-4 w-4" />
                            {t.farmer.declineProposal}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Rescheduling History */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {t.farmer.reschedulingHistory}
                  </h3>
                  {proposalsHistory.length === 0 ? (
                    <p className="text-xs text-slate-500">{t.common.noData}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2 pr-3">Token</th>
                            <th className="py-2 pr-3">Type</th>
                            <th className="py-2 pr-3">From → To</th>
                            <th className="py-2 pr-3">Reason</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {proposalsHistory.map((h) => (
                            <tr key={h.id}>
                              <td className="py-2.5 pr-3 font-mono font-bold">
                                {h.booking?.bookingToken}
                              </td>
                              <td className="py-2.5 pr-3">{h.proposalType}</td>
                              <td className="py-2.5 pr-3">
                                {h.originalSlot?.label} → {h.proposedSlot?.label}
                              </td>
                              <td className="py-2.5 pr-3 text-slate-600">{h.reason}</td>
                              <td className="py-2.5 font-bold">{h.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Automatic Rescheduling Preferences (Default OFF) */}
              <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 h-fit">
                <div className="flex items-center gap-2 text-emerald-700">
                  <Settings className="h-5 w-5" />
                  <h3 className="text-base font-extrabold text-slate-900">
                    {t.farmer.autoPrefTitle}
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{t.farmer.autoPrefDesc}</p>

                <div className="space-y-3 text-xs">
                  <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                    <span className="font-bold text-slate-800">{t.farmer.autoRescheduleToggle}</span>
                    <input
                      type="checkbox"
                      checked={prefForm.autoRescheduleEnabled}
                      onChange={(e) =>
                        setPrefForm((f) => ({ ...f, autoRescheduleEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <span>{t.farmer.allowPrepone}</span>
                    <input
                      type="checkbox"
                      checked={prefForm.allowPreponement}
                      onChange={(e) =>
                        setPrefForm((f) => ({ ...f, allowPreponement: e.target.checked }))
                      }
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <span>{t.farmer.allowPostpone}</span>
                    <input
                      type="checkbox"
                      checked={prefForm.allowPostponement}
                      onChange={(e) =>
                        setPrefForm((f) => ({ ...f, allowPostponement: e.target.checked }))
                      }
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {t.farmer.maxShiftHours}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="12"
                      value={prefForm.maxShiftHours}
                      onChange={(e) =>
                        setPrefForm((f) => ({ ...f, maxShiftHours: Number(e.target.value) || 4 }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>

                <button
                  onClick={() => savePreferences(prefForm)}
                  className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {t.common.save}
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: NOTIFICATION & SMS CENTRE */}
          {tab === 'notifications' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {t.farmer.notificationsTitle}
                </h2>
                <button
                  onClick={markAllRead}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {t.farmer.markAllRead}
                </button>
              </div>

              {notifications.length === 0 ? (
                <p className="text-sm text-slate-500">{t.common.noData}</p>
              ) : (
                <div className="space-y-3">
                  {notifications.map((n) => {
                    const text =
                      language === 'te-IN'
                        ? n.messageTe
                        : language === 'hi-IN'
                          ? n.messageHi
                          : n.messageEn;
                    return (
                      <div
                        key={n.id}
                        onClick={async () => {
                          if (!n.isRead) {
                            await api.put(`/farmers/notifications/${n.id}/read`, {});
                            loadAll();
                          }
                        }}
                        className={`cursor-pointer rounded-xl border p-4 transition ${
                          n.isRead
                            ? 'border-slate-200 bg-white'
                            : 'border-emerald-300 bg-emerald-50/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {n.eventType}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                n.deliveryStatus === 'DELIVERED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : n.deliveryStatus === 'FAILED'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {n.channel}: {n.deliveryStatus} ({n.provider})
                            </span>
                            {!n.isRead && (
                              <span className="h-2 w-2 rounded-full bg-emerald-600" />
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {new Date(n.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-800">{text}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: FARMER PROFILE */}
          {tab === 'profile' && (
            <form
              onSubmit={saveProfile}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5 max-w-3xl"
            >
              <h2 className="text-lg font-extrabold text-slate-900">{t.farmer.profileTitle}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.fullNameLabel}
                  </label>
                  <input
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm((f) => ({ ...f, fullName: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.languageLabel}
                  </label>
                  <select
                    value={profileForm.preferredLanguage}
                    onChange={(e) =>
                      setProfileForm((f) => ({
                        ...f,
                        preferredLanguage: e.target.value as LanguageCode,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.nativeLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.villageLabel}
                  </label>
                  <input
                    value={profileForm.village}
                    onChange={(e) => setProfileForm((f) => ({ ...f, village: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.mandalLabel}
                  </label>
                  <input
                    value={profileForm.mandal}
                    onChange={(e) => setProfileForm((f) => ({ ...f, mandal: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.districtLabel}
                  </label>
                  <input
                    value={profileForm.district}
                    onChange={(e) => setProfileForm((f) => ({ ...f, district: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.stateLabel}
                  </label>
                  <input
                    value={profileForm.state}
                    onChange={(e) => setProfileForm((f) => ({ ...f, state: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.vehicleTypeLabel}
                  </label>
                  <select
                    value={profileForm.vehicleType}
                    onChange={(e) => setProfileForm((f) => ({ ...f, vehicleType: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="TRACTOR">Tractor</option>
                    <option value="MINI_TRUCK">Mini Truck</option>
                    <option value="TRUCK">Truck</option>
                    <option value="AUTO">Goods Auto</option>
                    <option value="BULLOCK_CART">Bullock Cart</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.auth.vehicleNumberLabel}
                  </label>
                  <input
                    value={profileForm.vehicleNumber}
                    onChange={(e) =>
                      setProfileForm((f) => ({ ...f, vehicleNumber: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
              >
                {t.common.save}
              </button>
            </form>
          )}
        </>
      )}

      {/* Gate Pass Modal */}
      {activeGatePass && (
        <GatePassModal
          booking={activeGatePass}
          farmerNameFallback={user?.fullName}
          onClose={() => setActiveGatePass(null)}
        />
      )}

      {/* Manual Reschedule Modal */}
      {manualBookingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-extrabold text-slate-900">
              {t.farmer.manualReschedule}
            </h3>
            {manualSlots.length === 0 ? (
              <p className="text-xs text-slate-600">
                No alternative slots with sufficient capacity found on this date.
              </p>
            ) : (
              <select
                value={manualTargetSlotId}
                onChange={(e) => setManualTargetSlotId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                {manualSlots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.remainingVehicles} vehicles / {s.remainingQuantityQtl} Qtl free)
                  </option>
                ))}
              </select>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setManualBookingId('')}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                {t.common.cancel}
              </button>
              <button
                disabled={!manualTargetSlotId}
                onClick={submitManualReschedule}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
