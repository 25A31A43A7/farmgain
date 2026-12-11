import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Building2,
  CheckCircle2,
  Download,
  FileBarChart2,
  Plus,
  RefreshCw,
  Settings,
  Users,
  Wheat,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { api } from '../services/api';

type AdminTab = 'analytics' | 'centres' | 'commodities' | 'people' | 'reports';
const PIE_COLORS = ['#059669', '#10b981', '#0ea5e9', '#f59e0b', '#8b5cf6'];

export function AdminPortal() {
  const { user } = useAuth();
  const { t, localizedName, formatCurrency, formatNumber } = useLanguage();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [dashboard, setDashboard] = useState<any>(null);
  const [centres, setCentres] = useState<any[]>([]);
  const [commodities, setCommodities] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [operatorsData, setOperatorsData] = useState<{ operators: any[]; auditLogs: any[] }>({
    operators: [],
    auditLogs: [],
  });
  const [configs, setConfigs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [filterCentreId, setFilterCentreId] = useState('');
  const [filterCommodityId, setFilterCommodityId] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // New Commodity Form
  const [newCrop, setNewCrop] = useState({
    code: '',
    nameEn: '',
    nameTe: '',
    nameHi: '',
    mspPerQuintal: 2500,
    maxMoisturePct: 14,
    qualityRequirements: 'Clean FAQ grain',
    activeSeason: 'Kharif 2026-27 (Demo)',
  });

  // New Centre Form
  const [newCentre, setNewCentre] = useState({
    code: '',
    nameEn: '',
    nameTe: '',
    nameHi: '',
    centreType: 'APMC',
    latitude: 16.75,
    longitude: 81.1,
    address: '',
    district: 'Eluru',
    dailyIntakeCapacityQtl: 1200,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterCentreId) qs.set('centreId', filterCentreId);
      if (filterCommodityId) qs.set('commodityId', filterCommodityId);
      if (filterDateFrom) qs.set('dateFrom', filterDateFrom);
      if (filterDateTo) qs.set('dateTo', filterDateTo);

      const [dashRes, cenRes, comRes, frmRes, opRes, cfgRes] = await Promise.all([
        api.get<any>(`/admin/dashboard?${qs.toString()}`),
        api.get<{ centres: any[] }>('/admin/centres'),
        api.get<{ commodities: any[] }>('/admin/commodities'),
        api.get<{ farmers: any[] }>('/admin/farmers'),
        api.get<{ operators: any[]; auditLogs: any[] }>('/admin/operators'),
        api.get<{ configs: any[] }>('/admin/config'),
      ]);

      setDashboard(dashRes);
      setCentres(cenRes.centres);
      setCommodities(comRes.commodities);
      setFarmers(frmRes.farmers);
      setOperatorsData(opRes);
      setConfigs(cfgRes.configs);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load admin analytics.',
      });
    } finally {
      setLoading(false);
    }
  }, [filterCentreId, filterCommodityId, filterDateFrom, filterDateTo]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateCentreVerification = async (
    id: string,
    payload: Record<string, unknown>
  ) => {
    try {
      await api.put(`/admin/centres/${id}/verification`, payload);
      setBanner({ type: 'success', text: 'Centre configuration updated.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    }
  };

  const handleAddCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/centres', {
        ...newCentre,
        verificationStatus: 'VERIFIED',
      });
      setNewCentre({
        code: '',
        nameEn: '',
        nameTe: '',
        nameHi: '',
        centreType: 'APMC',
        latitude: 16.75,
        longitude: 81.1,
        address: '',
        district: 'Eluru',
        dailyIntakeCapacityQtl: 1200,
      });
      setBanner({ type: 'success', text: 'Procurement centre registered.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Create failed.' });
    }
  };

  const handleAddCommodity = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/commodities', newCrop);
      setNewCrop({
        code: '',
        nameEn: '',
        nameTe: '',
        nameHi: '',
        mspPerQuintal: 2500,
        maxMoisturePct: 14,
        qualityRequirements: 'Clean FAQ grain',
        activeSeason: 'Kharif 2026-27 (Demo)',
      });
      setBanner({ type: 'success', text: 'Commodity & sample MSP added.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Add failed.' });
    }
  };

  const updateCommodityMsp = async (commodityId: string, currentRate: number) => {
    const val = window.prompt('Enter new sample MSP rate (INR / Quintal):', String(currentRate));
    if (!val) return;
    try {
      await api.put(`/admin/commodities/${commodityId}/msp`, {
        mspPerQuintal: Number(val),
      });
      setBanner({ type: 'success', text: 'Sample MSP record updated.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'MSP update failed.' });
    }
  };

  const downloadReportJson = async () => {
    const data = await api.get<any>('/admin/reports');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FarmGain-District-Report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kpis = dashboard?.kpis;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-900 to-emerald-900 p-6 text-white shadow-md">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
            FarmGain • {t.admin.title}
          </p>
          <h1 className="text-2xl font-extrabold">
            {user?.adminProfile?.district || 'District Procurement Cell'}
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Admin: {user?.fullName} • Live database analytics ({t.common.demoOnly})
          </p>
        </div>

        <button
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
        >
          <RefreshCw className="h-4 w-4" />
          {t.common.refresh}
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { key: 'analytics', label: t.nav.analytics, icon: Activity },
            { key: 'centres', label: t.nav.adminCentres, icon: Building2 },
            { key: 'commodities', label: t.nav.adminCommodities, icon: Wheat },
            { key: 'people', label: 'Farmers & Operators', icon: Users },
            { key: 'reports', label: t.nav.reports, icon: FileBarChart2 },
          ] as Array<{ key: AdminTab; label: string; icon: any }>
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
          {/* TAB 1: ANALYTICS */}
          {tab === 'analytics' && dashboard && (
            <div className="space-y-6">
              {/* Filters */}
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
                <select
                  value={filterCentreId}
                  onChange={(e) => setFilterCentreId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">All Procurement Centres</option>
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {localizedName(c)}
                    </option>
                  ))}
                </select>
                <select
                  value={filterCommodityId}
                  onChange={(e) => setFilterCommodityId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">All Commodities</option>
                  {commodities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {localizedName(c)}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              {/* KPI Grid */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: t.admin.totalFarmers, value: kpis.totalFarmers },
                  { label: t.admin.verifiedCentres, value: kpis.verifiedCentres },
                  { label: t.admin.activeBookings, value: kpis.activeBookings },
                  { label: t.admin.completedProcurements, value: kpis.completedProcurements },
                  {
                    label: t.admin.totalProcured,
                    value: `${formatNumber(kpis.totalProcuredQtyQtl)} Qtl`,
                  },
                  {
                    label: `${t.admin.totalValue} (${t.common.demoOnly})`,
                    value: formatCurrency(kpis.estimatedProcurementValueInr),
                  },
                  { label: t.admin.slotUtil, value: `${kpis.slotUtilizationPct}%` },
                  {
                    label: 'Notifications Logged',
                    value: dashboard.notificationStats?.total || 0,
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <p className="text-xs font-semibold text-slate-500">{card.label}</p>
                    <p className="mt-1 text-2xl font-extrabold text-emerald-700">{card.value}</p>
                  </div>
                ))}
              </div>

              {/* Charts Row */}
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-900 mb-4">
                    {t.admin.centreWiseTitle} (Procured Qtl & Bookings)
                  </h3>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dashboard.centreWise}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="nameEn" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="procuredQtl" name="Procured (Qtl)" fill="#059669" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="bookings" name="Bookings" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-900 mb-4">
                    {t.admin.commodityWiseTitle} (Declared Qtl)
                  </h3>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={dashboard.commodityWise}
                          dataKey="declaredQtl"
                          nameKey="nameEn"
                          cx="50%"
                          cy="50%"
                          outerRadius={95}
                          label
                        >
                          {dashboard.commodityWise.map((_: unknown, idx: number) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Line Chart & Notification Stats */}
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-900 mb-4">
                    Daily District Activity (Database Records)
                  </h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={dashboard.dailyActivity}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="quantityQtl"
                          name="Quantity (Qtl)"
                          stroke="#059669"
                          strokeWidth={3}
                        />
                        <Line
                          type="monotone"
                          dataKey="bookings"
                          name="Bookings"
                          stroke="#f59e0b"
                          strokeWidth={2}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {t.admin.notifMonitorTitle}
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {Object.entries(dashboard.notificationStats || {}).map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-slate-50 p-3">
                        <p className="text-[11px] font-bold uppercase text-slate-500">{k}</p>
                        <p className="text-lg font-extrabold text-slate-900">{String(v)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Congestion Table */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-sm font-extrabold text-slate-900 mb-3">
                  Centre Congestion & Queue Status
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Centre</th>
                        <th className="py-2 pr-3">District</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Est. Queue</th>
                        <th className="py-2">Daily Intake</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.congestionSummary.map((c: any) => (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-3 font-bold">{c.nameEn}</td>
                          <td className="py-2.5 pr-3">{c.district}</td>
                          <td className="py-2.5 pr-3 font-bold">{c.operationalStatus}</td>
                          <td className="py-2.5 pr-3">{c.estimatedQueueMinutes} mins</td>
                          <td className="py-2.5">
                            {c.currentIntakeQtl} / {c.dailyIntakeCapacityQtl} Qtl
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CENTRES & APPROVALS */}
          {tab === 'centres' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {t.admin.centreApprovalTitle}
                </h2>
                <div className="space-y-3">
                  {centres.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {localizedName(c)}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-bold">
                            {c.centreType}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold ${
                              c.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : c.verificationStatus === 'PENDING'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {c.verificationStatus}
                          </span>
                        </div>
                        <p className="text-slate-500 mt-1">
                          {c.district} • Daily Cap: {c.dailyIntakeCapacityQtl} Qtl •{' '}
                          {c.maxVehiclesPerSlot} vehicles/slot
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {c.verificationStatus !== 'VERIFIED' && (
                          <button
                            onClick={() =>
                              updateCentreVerification(c.id, { verificationStatus: 'VERIFIED' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t.admin.approve}
                          </button>
                        )}
                        {c.verificationStatus !== 'REJECTED' && (
                          <button
                            onClick={() =>
                              updateCentreVerification(c.id, { verificationStatus: 'REJECTED' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 font-bold text-rose-700"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {t.admin.reject}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const nextCap = window.prompt(
                              'New Daily Capacity (Qtl):',
                              String(c.dailyIntakeCapacityQtl)
                            );
                            if (nextCap) {
                              updateCentreVerification(c.id, {
                                dailyIntakeCapacityQtl: Number(nextCap),
                              });
                            }
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 font-bold text-slate-700"
                        >
                          Edit Cap
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleAddCentre}
                className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3 h-fit"
              >
                <h3 className="text-base font-extrabold text-slate-900">Register New Centre</h3>
                <input
                  required
                  placeholder="Code (e.g. ELR-APMC-07)"
                  value={newCentre.code}
                  onChange={(e) => setNewCentre((f) => ({ ...f, code: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Name (English)"
                  value={newCentre.nameEn}
                  onChange={(e) => setNewCentre((f) => ({ ...f, nameEn: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  placeholder="Name (Telugu)"
                  value={newCentre.nameTe}
                  onChange={(e) => setNewCentre((f) => ({ ...f, nameTe: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  placeholder="Name (Hindi)"
                  value={newCentre.nameHi}
                  onChange={(e) => setNewCentre((f) => ({ ...f, nameHi: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newCentre.centreType}
                    onChange={(e) => setNewCentre((f) => ({ ...f, centreType: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="APMC">APMC</option>
                    <option value="PACS">PACS</option>
                    <option value="RBK">RBK</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                  <input
                    required
                    placeholder="District"
                    value={newCentre.district}
                    onChange={(e) => setNewCentre((f) => ({ ...f, district: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <input
                  required
                  placeholder="Full Address"
                  value={newCentre.address}
                  onChange={(e) => setNewCentre((f) => ({ ...f, address: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.0001"
                    placeholder="Latitude"
                    value={newCentre.latitude}
                    onChange={(e) =>
                      setNewCentre((f) => ({ ...f, latitude: Number(e.target.value) }))
                    }
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder="Longitude"
                    value={newCentre.longitude}
                    onChange={(e) =>
                      setNewCentre((f) => ({ ...f, longitude: Number(e.target.value) }))
                    }
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Add Verified Centre
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: COMMODITIES & SAMPLE MSP */}
          {tab === 'commodities' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                <h2 className="text-lg font-extrabold text-slate-900">
                  Configured Commodities ({t.common.demoOnly})
                </h2>
                {commodities.map((c) => {
                  const latest = c.mspRecords?.[0];
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-xs"
                    >
                      <div>
                        <p className="font-bold text-sm text-slate-900">
                          {localizedName(c)} ({c.code})
                        </p>
                        <p className="text-slate-500">
                          Max Moisture: {c.maxMoisturePct}% • Bag: {c.bagWeightKg}kg • Maund:{' '}
                          {c.maundWeightKg}kg
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {c.dataSource} • {c.verificationStatus}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-extrabold text-emerald-700">
                          {formatCurrency(latest?.mspPerQuintal || 0)} / Qtl
                        </p>
                        <button
                          onClick={() => updateCommodityMsp(c.id, latest?.mspPerQuintal || 2300)}
                          className="mt-1 rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Update Sample MSP
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleAddCommodity}
                className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3 h-fit"
              >
                <h3 className="text-base font-extrabold text-slate-900">
                  {t.admin.addCommodityTitle}
                </h3>
                <input
                  required
                  placeholder="Code (e.g. RED_GRAM)"
                  value={newCrop.code}
                  onChange={(e) => setNewCrop((f) => ({ ...f, code: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="English Name"
                  value={newCrop.nameEn}
                  onChange={(e) => setNewCrop((f) => ({ ...f, nameEn: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Telugu Name (తెలుగు)"
                  value={newCrop.nameTe}
                  onChange={(e) => setNewCrop((f) => ({ ...f, nameTe: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Hindi Name (हिन्दी)"
                  value={newCrop.nameHi}
                  onChange={(e) => setNewCrop((f) => ({ ...f, nameHi: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="number"
                    placeholder="Sample MSP / Qtl"
                    value={newCrop.mspPerQuintal}
                    onChange={(e) =>
                      setNewCrop((f) => ({ ...f, mspPerQuintal: Number(e.target.value) }))
                    }
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    required
                    type="number"
                    placeholder="Max Moisture %"
                    value={newCrop.maxMoisturePct}
                    onChange={(e) =>
                      setNewCrop((f) => ({ ...f, maxMoisturePct: Number(e.target.value) }))
                    }
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <input
                  required
                  placeholder="Quality Requirements"
                  value={newCrop.qualityRequirements}
                  onChange={(e) =>
                    setNewCrop((f) => ({ ...f, qualityRequirements: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white"
                >
                  Add Commodity (Demo)
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: FARMERS & OPERATORS */}
          {tab === 'people' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                <h3 className="text-base font-extrabold text-slate-900">
                  Registered Farmers ({farmers.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Location</th>
                        <th className="py-2 pr-3">Vehicle</th>
                        <th className="py-2">Bookings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {farmers.map((f) => (
                        <tr key={f.id}>
                          <td className="py-2 pr-3 font-bold">
                            {f.user?.fullName}{' '}
                            {f.user?.isDemoAccount && (
                              <span className="text-[10px] text-amber-700">(Demo)</span>
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            {f.village}, {f.district}
                          </td>
                          <td className="py-2 pr-3">{f.vehicleType}</td>
                          <td className="py-2">{f._count?.bookings || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                <h3 className="text-base font-extrabold text-slate-900">Depot Operators</h3>
                <div className="space-y-2">
                  {operatorsData.operators.map((op) => (
                    <div
                      key={op.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {op.user?.fullName} ({op.employeeCode})
                        </p>
                        <p className="text-slate-500">{op.centre?.nameEn}</p>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-700">
                        {op._count?.weighbridgeChecks || 0} checks
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: REPORTS, AUDIT LOGS & CONFIG */}
          {tab === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">{t.admin.reportsTitle}</h2>
                  <p className="text-xs text-slate-500">
                    Export FarmGain district bookings, weighbridge transactions, and rescheduling audits.
                  </p>
                </div>
                <button
                  onClick={downloadReportJson}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" />
                  Export District Report (JSON)
                </button>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                  <div className="flex items-center gap-2">
                    <Settings className="h-4 w-4 text-emerald-700" />
                    <h3 className="text-sm font-extrabold text-slate-900">System Configuration</h3>
                  </div>
                  {configs.map((cfg) => (
                    <div
                      key={cfg.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-slate-800">{cfg.key}</p>
                        <p className="text-slate-500">{cfg.description}</p>
                      </div>
                      <button
                        onClick={async () => {
                          const val = window.prompt(`Update ${cfg.key}:`, cfg.value);
                          if (val !== null) {
                            await api.put('/admin/config', { key: cfg.key, value: val });
                            loadAll();
                          }
                        }}
                        className="rounded-lg bg-slate-100 px-3 py-1 font-bold text-slate-800 hover:bg-slate-200"
                      >
                        {cfg.value}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-900">Recent Audit Logs</h3>
                  <div className="max-h-80 overflow-y-auto space-y-2">
                    {operatorsData.auditLogs.map((log) => (
                      <div key={log.id} className="rounded-xl bg-slate-50 p-3 text-xs">
                        <div className="flex justify-between font-bold">
                          <span className="text-emerald-800">{log.action}</span>
                          <span className="text-slate-400">
                            {new Date(log.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5">
                          Actor: {log.actor?.fullName || 'System'} ({log.actorRole}) •{' '}
                          {log.entityType}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
