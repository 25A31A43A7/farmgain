import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, Share2, ShieldCheck, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { buildWhatsappShareUrl, generateGatePassPdf } from '../utils/formatters';

export interface GatePassBooking {
  id: string;
  bookingToken: string;
  verificationCode: string;
  bookingDate: string;
  slotWindow: string;
  assignedBay?: number | null;
  quantityQuintals: number;
  estimatedPayoutInr: number;
  status: string;
  centre: {
    nameEn: string;
    nameTe: string;
    nameHi: string;
    address: string;
  };
  commodity: {
    nameEn: string;
    nameTe: string;
    nameHi: string;
  };
  farmer?: {
    user: { fullName: string };
  };
}

interface GatePassModalProps {
  booking: GatePassBooking;
  farmerNameFallback?: string;
  onClose: () => void;
}

export function GatePassModal({ booking, farmerNameFallback, onClose }: GatePassModalProps) {
  const { t, language, localizedName, formatCurrency, formatNumber } = useLanguage();
  const [qrUrl, setQrUrl] = useState<string>('');

  const farmerName = booking.farmer?.user?.fullName || farmerNameFallback || 'Farmer';
  const verificationUrl = `${window.location.origin}/verify?token=${encodeURIComponent(
    booking.bookingToken
  )}`;

  useEffect(() => {
    QRCode.toDataURL(verificationUrl, { width: 220, margin: 1 })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [verificationUrl]);

  const centreName = localizedName(booking.centre);
  const cropName = localizedName(booking.commodity);

  const handleDownloadPdf = async () => {
    await generateGatePassPdf({
      bookingToken: booking.bookingToken,
      verificationUrl,
      farmerName,
      centreName: booking.centre.nameEn,
      centreAddress: booking.centre.address,
      commodityName: booking.commodity.nameEn,
      quantityQuintals: booking.quantityQuintals,
      bookingDate: booking.bookingDate,
      slotWindow: booking.slotWindow,
      assignedBay: booking.assignedBay,
      estimatedPayoutInr: booking.estimatedPayoutInr,
      status: booking.status,
    });
  };

  const whatsappHref = buildWhatsappShareUrl({
    token: booking.bookingToken,
    centreName,
    cropName,
    qtyQtl: booking.quantityQuintals,
    date: booking.bookingDate,
    timeWindow: booking.slotWindow,
    language,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-emerald-700 px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-emerald-200" />
            <div>
              <h3 className="text-lg font-bold">FarmGain — {t.farmer.gatePassTitle}</h3>
              <p className="text-xs text-emerald-100">{booking.bookingToken}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-emerald-100 hover:bg-emerald-600 no-print"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 sm:flex-row">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                {t.farmer.tokenLabel}
              </span>
              <p className="text-2xl font-extrabold tracking-tight text-slate-900">
                {booking.bookingToken}
              </p>
              <span className="inline-block rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                {booking.status}
              </span>
            </div>
            {qrUrl && (
              <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                <img src={qrUrl} alt="Gate Pass QR Code" className="h-28 w-28" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.auth.fullNameLabel}</p>
              <p className="font-semibold text-slate-900">{farmerName}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.farmer.assignedBay}</p>
              <p className="font-semibold text-slate-900">
                {booking.assignedBay ? `Bay #${booking.assignedBay}` : 'Gate Assigned'}
              </p>
            </div>
            <div className="col-span-2 rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.nav.centres}</p>
              <p className="font-semibold text-slate-900">{centreName}</p>
              <p className="text-xs text-slate-500">{booking.centre.address}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.farmer.selectCrop}</p>
              <p className="font-semibold text-slate-900">{cropName}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.common.quantity}</p>
              <p className="font-semibold text-slate-900">
                {formatNumber(booking.quantityQuintals)} {t.common.quintals}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.common.date}</p>
              <p className="font-semibold text-slate-900">{booking.bookingDate}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{t.common.timeWindow}</p>
              <p className="font-semibold text-slate-900">{booking.slotWindow}</p>
            </div>
            <div className="col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">
                {t.farmer.estimatedPayout} ({t.common.demoOnly})
              </span>
              <span className="text-base font-extrabold text-emerald-700">
                {formatCurrency(booking.estimatedPayoutInr)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            QR encodes secure FarmGain verification URL only (no Aadhaar, bank details, or credentials).
          </p>

          <div className="flex flex-wrap gap-2 pt-1 no-print">
            <button
              onClick={() => window.print()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              {t.common.print}
            </button>
            <button
              onClick={handleDownloadPdf}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              {t.common.downloadPdf}
            </button>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700"
            >
              <Share2 className="h-4 w-4" />
              {t.common.shareWhatsapp}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
