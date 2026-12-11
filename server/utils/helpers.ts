import crypto from 'crypto';

export type SupportedUnit = 'KG' | 'QUINTAL' | 'TONNE' | 'BAG' | 'MAUND';
export type SupportedLanguage = 'en-IN' | 'te-IN' | 'hi-IN';

export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidIndianMobile(raw: string): boolean {
  const normalized = normalizeIndianMobile(raw);
  return /^[6-9]\d{9}$/.test(normalized);
}

export function formatIndianMobileWithCountryCode(raw: string): string {
  const normalized = normalizeIndianMobile(raw);
  return `+91${normalized}`;
}

export function convertToQuintals(
  quantity: number,
  unit: SupportedUnit,
  bagWeightKg = 50,
  maundWeightKg = 40
): number {
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  let kg = 0;
  switch (unit) {
    case 'KG':
      kg = quantity;
      break;
    case 'QUINTAL':
      kg = quantity * 100;
      break;
    case 'TONNE':
      kg = quantity * 1000;
      break;
    case 'BAG':
      kg = quantity * bagWeightKg;
      break;
    case 'MAUND':
      kg = quantity * maundWeightKg;
      break;
    default:
      kg = quantity * 100;
  }
  return Math.round((kg / 100) * 100) / 100;
}

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function generateBookingToken(): string {
  const random = crypto.randomInt(1000, 9999);
  const alpha = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `FG-${alpha}${random}`;
}

export function generateVerificationCode(): string {
  return crypto.randomBytes(12).toString('hex');
}

export function generateReceiptNumber(): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomInt(1000, 9999);
  return `FG-RCP-${stamp}-${rand}`;
}

export function generateSettlementReference(): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `DBT-DEMO-${rand}`;
}

export function formatHourTo12h(hour24: number): string {
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12} ${period}`;
}

export function formatTimeWindowLabel(windowStart: string, windowEnd: string): string {
  const startHour = Number(windowStart.split(':')[0]);
  const endHour = Number(windowEnd.split(':')[0]);
  return `${formatHourTo12h(startHour)}–${formatHourTo12h(endHour)}`;
}

export function getTodayDateISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function parseSlotStartHour(windowStart: string): number {
  return Number(windowStart.split(':')[0] || 0);
}
