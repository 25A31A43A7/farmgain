import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { LanguageCode } from '../translations';

export type CropUnit = 'KG' | 'QUINTAL' | 'TONNE' | 'BAG' | 'MAUND';

export function convertQuantityToQuintals(
  qty: number,
  unit: CropUnit,
  bagWeightKg = 50,
  maundWeightKg = 40
): number {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  let kg = 0;
  switch (unit) {
    case 'KG':
      kg = qty;
      break;
    case 'QUINTAL':
      kg = qty * 100;
      break;
    case 'TONNE':
      kg = qty * 1000;
      break;
    case 'BAG':
      kg = qty * bagWeightKg;
      break;
    case 'MAUND':
      kg = qty * maundWeightKg;
      break;
  }
  return Math.round((kg / 100) * 100) / 100;
}

export function buildWhatsappShareUrl(params: {
  token: string;
  centreName: string;
  cropName: string;
  qtyQtl: number;
  date: string;
  timeWindow: string;
  language: LanguageCode;
}): string {
  let text = '';
  if (params.language === 'te-IN') {
    text = `FarmGain డిజిటల్ గేట్ పాస్\nటోకెన్: ${params.token}\nకేంద్రం: ${params.centreName}\nపంట: ${params.cropName}\nపరిమాణం: ${params.qtyQtl} క్వింటాళ్ళు\nతేదీ: ${params.date}\nసమయం: ${params.timeWindow}`;
  } else if (params.language === 'hi-IN') {
    text = `FarmGain डिजिटल गेट पास\nटोकन: ${params.token}\nकेंद्र: ${params.centreName}\nफसल: ${params.cropName}\nमात्रा: ${params.qtyQtl} क्विंटल\nतारीख: ${params.date}\nसमय: ${params.timeWindow}`;
  } else {
    text = `FarmGain Digital Gate Pass\nToken: ${params.token}\nCentre: ${params.centreName}\nCommodity: ${params.cropName}\nQuantity: ${params.qtyQtl} Qtl\nDate: ${params.date}\nTime: ${params.timeWindow}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function generateGatePassPdf(params: {
  bookingToken: string;
  verificationUrl: string;
  farmerName: string;
  centreName: string;
  centreAddress: string;
  commodityName: string;
  quantityQuintals: number;
  bookingDate: string;
  slotWindow: string;
  assignedBay?: number | null;
  estimatedPayoutInr: number;
  status: string;
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const qrDataUrl = await QRCode.toDataURL(params.verificationUrl, {
    width: 180,
    margin: 1,
  });

  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text('FarmGain — Digital Gate Pass', 16, 15);
  doc.setFontSize(10);
  doc.text('AI-Assisted Agricultural Procurement & Smart Slot Platform', 16, 22);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text(`Booking Token: ${params.bookingToken}`, 16, 42);
  doc.setFontSize(11);
  doc.text(`Status: ${params.status}`, 16, 50);

  doc.addImage(qrDataUrl, 'PNG', 148, 35, 44, 44);

  const lines: Array<[string, string]> = [
    ['Farmer Name', params.farmerName],
    ['Procurement Centre', params.centreName],
    ['Centre Address', params.centreAddress],
    ['Commodity', params.commodityName],
    ['Declared Quantity', `${params.quantityQuintals} Quintals`],
    ['Arrival Date', params.bookingDate],
    ['Time Window', params.slotWindow],
    ['Assigned Bay', params.assignedBay ? `Bay ${params.assignedBay}` : 'Assigned at Gate'],
    ['Est. Gross Payout (Sample)', `INR ${Math.round(params.estimatedPayoutInr).toLocaleString('en-IN')}`],
  ];

  let y = 65;
  doc.setFontSize(10.5);
  for (const [label, val] of lines) {
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, 16, y);
    doc.setFont('helvetica', 'normal');
    doc.text(val, 68, y, { maxWidth: 122 });
    y += 10;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(16, y + 6, 194, y + 6);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Note: Estimated payout is based on demo sample MSP rates and is subject to physical weighbridge & moisture inspection.',
    16,
    y + 14,
    { maxWidth: 178 }
  );

  doc.save(`FarmGain-GatePass-${params.bookingToken}.pdf`);
}

export function generateReceiptPdf(params: {
  receiptNumber: string;
  bookingToken: string;
  farmerName: string;
  centreName: string;
  commodityName: string;
  grossWeightKg: number;
  tareWeightKg: number;
  netWeightKg: number;
  netQuantityQuintals: number;
  moisturePct: number;
  deductionPct: number;
  payableQuantityQuintals: number;
  finalPayableInr: number;
  settlementReference: string;
  settlementStatus: string;
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(4, 120, 87);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('FarmGain — Procurement & Weighbridge Receipt', 16, 15);
  doc.setFontSize(10);
  doc.text(`Receipt No: ${params.receiptNumber} | Token: ${params.bookingToken}`, 16, 22);

  doc.setTextColor(15, 23, 42);
  let y = 42;
  const rows: Array<[string, string]> = [
    ['Farmer Name', params.farmerName],
    ['Procurement Centre', params.centreName],
    ['Commodity', params.commodityName],
    ['Gross Weight', `${params.grossWeightKg} kg`],
    ['Tare Weight', `${params.tareWeightKg} kg`],
    ['Net Weight', `${params.netWeightKg} kg (${params.netQuantityQuintals} Qtl)`],
    ['Moisture / Deduction', `${params.moisturePct}% moisture (${params.deductionPct}% deduction)`],
    ['Payable Quantity', `${params.payableQuantityQuintals} Qtl`],
    ['Final Payable (Demo)', `INR ${params.finalPayableInr.toLocaleString('en-IN')}`],
    ['Demo DBT Reference', `${params.settlementReference} (${params.settlementStatus})`],
  ];

  doc.setFontSize(11);
  for (const [k, v] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(`${k}:`, 16, y);
    doc.setFont('helvetica', 'normal');
    doc.text(v, 76, y);
    y += 10;
  }

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'FarmGain Demo Notice: DBT settlement shown above is a demonstration workflow simulation and does not represent an actual banking transfer.',
    16,
    y + 10,
    { maxWidth: 178 }
  );
  doc.save(`FarmGain-Receipt-${params.receiptNumber}.pdf`);
}
