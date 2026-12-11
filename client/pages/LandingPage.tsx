import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Clock,
  MapPin,
  QrCode,
  Scale,
  ShieldCheck,
  Sprout,
  Truck,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { api } from '../services/api';
import { ProcurementMap, type MapCentreItem } from '../components/ProcurementMap';

export function LandingPage() {
  const { t, localizedName } = useLanguage();
  const [centres, setCentres] = useState<MapCentreItem[]>([]);

  useEffect(() => {
    api
      .get<{ centres: MapCentreItem[] }>('/centres')
      .then((res) => setCentres(res.centres))
      .catch(() => setCentres([]));
  }, []);

  return (
    <div className="min-h-screen bg-white">
      {/* Demo Notice Strip */}
      <div className="bg-emerald-900 px-4 py-2 text-center text-xs font-medium text-emerald-100">
        <span className="mr-2 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
          {t.demoBadge}
        </span>
        {t.demoDisclaimer}
      </div>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-800/60 px-3.5 py-1.5 text-xs font-semibold text-emerald-200">
                <Sprout className="h-4 w-4 text-emerald-300" />
                <span>FarmGain • {t.tagline}</span>
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl leading-tight">
                {t.landing.heroTitle}
              </h1>
              <p className="text-base text-emerald-100/90 sm:text-lg leading-relaxed">
                {t.landing.heroSubtitle}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-white shadow-lg hover:bg-emerald-400 transition"
                >
                  {t.landing.ctaFarmer}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-white/10 px-6 py-3 text-sm font-bold text-white hover:bg-white/20 transition"
                >
                  {t.landing.ctaLogin}
                </Link>
                <a
                  href="#centres-discovery"
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-emerald-200 hover:text-white transition"
                >
                  <MapPin className="h-4 w-4" />
                  {t.landing.ctaExplore}
                </a>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                {
                  icon: CalendarCheck,
                  title: '2-Hour Smart Slots',
                  desc: 'Transactional capacity locks prevent depot overbooking.',
                },
                {
                  icon: QrCode,
                  title: 'QR Digital Gate Pass',
                  desc: 'Instant verification token, PDF pass & WhatsApp share.',
                },
                {
                  icon: BellRing,
                  title: 'Prepone & Postpone Alerts',
                  desc: 'Localized EN / TE / HI SMS & one-tap slot updates.',
                },
                {
                  icon: Scale,
                  title: '5-Stage Weighbridge',
                  desc: 'Auditable arrival, gross, moisture, tare & receipt.',
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-2xl border border-emerald-700/60 bg-emerald-900/50 p-5 backdrop-blur"
                >
                  <card.icon className="h-7 w-7 text-emerald-300 mb-3" />
                  <h3 className="text-sm font-bold text-white">{card.title}</h3>
                  <p className="mt-1 text-xs text-emerald-100/80 leading-relaxed">{card.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Project Intro & Sample Impact Stats */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {t.landing.introTitle}
            </h2>
            <p className="text-slate-600 leading-relaxed">{t.landing.introDesc}</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-2">
              {[
                'Transparent Sample MSP & Unit Conversion',
                'OpenStreetMap & Leaflet Centre Discovery',
                'Kisan Mitra Multilingual AI + Voice',
                'Role-Based Farmer, Operator & Admin Portals',
              ].map((pt) => (
                <div key={pt} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-emerald-800">
                {t.landing.impactTitle}
              </h3>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                {t.common.demoOnly}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {[
                { val: t.landing.stat1Value, label: t.landing.stat1Label },
                { val: t.landing.stat2Value, label: t.landing.stat2Label },
                { val: t.landing.stat3Value, label: t.landing.stat3Label },
                { val: t.landing.stat4Value, label: t.landing.stat4Label },
              ].map((st) => (
                <div key={st.label} className="rounded-xl bg-white p-4 shadow-sm border border-emerald-100">
                  <p className="text-2xl font-extrabold text-emerald-700">{st.val}</p>
                  <p className="mt-1 text-xs font-medium text-slate-600">{st.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[11px] font-medium text-slate-500">{t.landing.impactNote}</p>
          </div>
        </div>
      </section>

      {/* How FarmGain Works */}
      <section className="bg-slate-50 py-14 border-y border-slate-200/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {t.landing.howItWorksTitle}
            </h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: MapPin, title: t.landing.step1Title, desc: t.landing.step1Desc },
              { icon: Clock, title: t.landing.step2Title, desc: t.landing.step2Desc },
              { icon: BellRing, title: t.landing.step3Title, desc: t.landing.step3Desc },
              { icon: Truck, title: t.landing.step4Title, desc: t.landing.step4Desc },
            ].map((step) => (
              <div
                key={step.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md transition"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <step.icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Smart Procurement Features & Farmer Benefits */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-4">
            <h3 className="text-xl font-extrabold text-slate-900">{t.landing.featuresTitle}</h3>
            <ul className="space-y-3 text-sm text-slate-600">
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Transactional slot capacity locks with temporary proposal holds and expiry cleanup.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Bot className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Kisan Mitra AI assistant with English, Telugu & Hindi voice recognition and speech playback.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Scale className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Configurable crop units (Kg, Quintals, Metric Tonnes, Bags, Maunds) with sample MSP estimates.</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-7 shadow-sm space-y-4">
            <h3 className="text-xl font-extrabold text-slate-900">
              {t.landing.farmerBenefitsTitle}
            </h3>
            <ul className="space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Zero Aadhaar or bank details required to register and reserve a slot in Demo Mode.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Automatic earlier-slot alerts when another booking cancels — farmer always keeps control.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Printable QR gate pass, PDF download, WhatsApp sharing, and weighbridge receipt tracking.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Centre Discovery Map Preview */}
      <section id="centres-discovery" className="bg-slate-50 py-14 border-t border-slate-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900">
                {t.landing.centreDiscoveryTitle}
              </h2>
              <p className="text-sm text-slate-600">
                Rajahmundry, Kadiyam, Vijayawada, Guntur, and Tirupati sample APMC / PACS / RBK depots.
              </p>
            </div>
            <Link
              to="/login"
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              {t.landing.ctaLogin}
            </Link>
          </div>

          <ProcurementMap centres={centres} heightClass="h-96" />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {centres.slice(0, 6).map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                      {c.centreType}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        c.operationalStatus === 'OPEN'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.operationalStatus}
                    </span>
                  </div>
                  <h4 className="mt-2 font-bold text-slate-900">{localizedName(c)}</h4>
                  <p className="text-xs text-slate-500">{c.district}</p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-600">
                  <span>Queue: ~{c.estimatedQueueMinutes ?? 15} mins</span>
                  <span>Open Slots: {c.availableSlotsCount ?? 0}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-emerald-950 py-10 text-emerald-100">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <Sprout className="h-5 w-5 text-emerald-400" />
            <span className="font-extrabold text-white">FarmGain</span>
          </div>
          <p className="text-xs text-emerald-200/80 text-center">{t.landing.footerNote}</p>
          <div className="flex gap-4 text-xs">
            <Link to="/login" className="hover:text-white">
              {t.nav.login}
            </Link>
            <Link to="/register" className="hover:text-white">
              {t.nav.register}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
