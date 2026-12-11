import { prisma } from '../utils/prisma.js';
import { dispatchSms } from '../providers/smsProvider.js';
import type { SupportedLanguage } from '../utils/helpers.js';

export interface LocalizedNotificationContent {
  messageEn: string;
  messageTe: string;
  messageHi: string;
}

export function buildBookingConfirmedMessages(p: {
  farmerName: string;
  token: string;
  centreNameEn: string;
  centreNameTe: string;
  centreNameHi: string;
  cropEn: string;
  cropTe: string;
  cropHi: string;
  qtyQtl: number;
  date: string;
  window: string;
  bay?: number | null;
  estimatedPayoutInr: number;
}): LocalizedNotificationContent {
  const bayEn = p.bay ? ` Bay: ${p.bay}.` : '';
  const bayTe = p.bay ? ` బే: ${p.bay}.` : '';
  const bayHi = p.bay ? ` बे: ${p.bay}.` : '';

  return {
    messageEn: `FarmGain: Your procurement slot is confirmed. Token: ${p.token}. Centre: ${p.centreNameEn}. Crop: ${p.cropEn}. Qty: ${p.qtyQtl} Qtl. Date: ${p.date}. Time: ${p.window}.${bayEn} Est. Payout: Rs.${Math.round(p.estimatedPayoutInr)}. Please arrive 15 mins early.`,
    messageTe: `FarmGain: మీ కొనుగోలు స్లాట్ నిర్ధారించబడింది. టోకెన్: ${p.token}. కేంద్రం: ${p.centreNameTe}. పంట: ${p.cropTe}. పరిమాణం: ${p.qtyQtl} క్వింటాళ్ళు. తేదీ: ${p.date}. సమయం: ${p.window}.${bayTe} అంచనా మొత్తం: రూ.${Math.round(p.estimatedPayoutInr)}. దయచేసి సమయానికి చేరుకోండి.`,
    messageHi: `FarmGain: आपका खरीद स्लॉट कन्फर्म हो गया है। टोकन: ${p.token}. केंद्र: ${p.centreNameHi}. फसल: ${p.cropHi}. मात्रा: ${p.qtyQtl} क्विंटल. तारीख: ${p.date}. समय: ${p.window}.${bayHi} अनुमानित भुगतान: रु.${Math.round(p.estimatedPayoutInr)}. कृपया समय पर पहुंचें।`,
  };
}

export function buildProposalMessages(p: {
  proposalType: 'PREPONEMENT' | 'POSTPONEMENT' | 'OPERATOR_ADJUSTMENT';
  token: string;
  centreNameEn: string;
  centreNameTe: string;
  centreNameHi: string;
  oldWindow: string;
  newWindow: string;
  date: string;
  reason: string;
  autoApplied?: boolean;
}): LocalizedNotificationContent {
  if (p.proposalType === 'PREPONEMENT') {
    const actionEn = p.autoApplied
      ? 'has been auto-moved per your preference'
      : 'can be moved earlier — please open FarmGain to Accept or Decline';
    const actionTe = p.autoApplied
      ? 'మీ ప్రాధాన్యత ప్రకారం ముందుకు మార్చబడింది'
      : 'ముందుగా అందుబాటులో ఉంది — FarmGain లో అంగీకరించండి లేదా తిరస్కరించండి';
    const actionHi = p.autoApplied
      ? 'आपकी प्राथमिकता के अनुसार पहले शिफ्ट हो गया है'
      : 'पहले उपलब्ध है — FarmGain में स्वीकार या अस्वीकार करें';

    return {
      messageEn: `FarmGain: Earlier slot available for Token ${p.token} at ${p.centreNameEn} (${p.date}). Current: ${p.oldWindow} -> Proposed: ${p.newWindow}. Reason: ${p.reason}. Slot ${actionEn}.`,
      messageTe: `FarmGain: టోకెన్ ${p.token} (${p.centreNameTe}, ${p.date}) కోసం ముందు స్లాట్ అందుబాటులో ఉంది. ప్రస్తుత: ${p.oldWindow} -> ప్రతిపాదిత: ${p.newWindow}. కారణం: ${p.reason}. ${actionTe}.`,
      messageHi: `FarmGain: टोकन ${p.token} (${p.centreNameHi}, ${p.date}) के लिए पहले का स्लॉट उपलब्ध है। वर्तमान: ${p.oldWindow} -> प्रस्तावित: ${p.newWindow}. कारण: ${p.reason}. ${actionHi}.`,
    };
  }

  return {
    messageEn: `FarmGain: Schedule advisory for Token ${p.token} at ${p.centreNameEn} (${p.date}). Current: ${p.oldWindow} -> Proposed: ${p.newWindow}. Reason: ${p.reason}. Please respond in FarmGain.`,
    messageTe: `FarmGain: టోకెన్ ${p.token} (${p.centreNameTe}, ${p.date}) స్లాట్ మార్పు సూచన. ప్రస్తుత: ${p.oldWindow} -> కొత్తది: ${p.newWindow}. కారణం: ${p.reason}. దయచేసి FarmGain లో స్పందించండి.`,
    messageHi: `FarmGain: टोकन ${p.token} (${p.centreNameHi}, ${p.date}) के लिए समय परिवर्तन सूचना। वर्तमान: ${p.oldWindow} -> नया प्रस्ताव: ${p.newWindow}. कारण: ${p.reason}. कृपया FarmGain में जवाब दें।`,
  };
}

export function buildSimpleEventMessages(p: {
  eventType: string;
  token?: string;
  centreNameEn?: string;
  centreNameTe?: string;
  centreNameHi?: string;
  detailEn: string;
  detailTe: string;
  detailHi: string;
}): LocalizedNotificationContent {
  const tokenPart = p.token ? ` [${p.token}]` : '';
  return {
    messageEn: `FarmGain${tokenPart}: ${p.detailEn}`,
    messageTe: `FarmGain${tokenPart}: ${p.detailTe}`,
    messageHi: `FarmGain${tokenPart}: ${p.detailHi}`,
  };
}

export function selectLocalizedText(
  content: LocalizedNotificationContent,
  lang: SupportedLanguage
): string {
  if (lang === 'te-IN') return content.messageTe;
  if (lang === 'hi-IN') return content.messageHi;
  return content.messageEn;
}

export async function createAndDispatchNotification(params: {
  farmerId: string;
  bookingId?: string | null;
  eventType: string;
  content: LocalizedNotificationContent;
  preferredLanguage: SupportedLanguage;
  mobile: string;
  sendSms: boolean;
  dedupKey?: string;
}) {
  // Prevent duplicate event notifications
  if (params.dedupKey) {
    const existing = await prisma.notification.findUnique({
      where: { dedupKey: params.dedupKey },
    });
    if (existing) {
      return existing;
    }
  }

  const localizedMessage = selectLocalizedText(params.content, params.preferredLanguage);

  // Always create IN_APP notification record
  let smsResult: Awaited<ReturnType<typeof dispatchSms>> = {
    provider: 'DEMO',
    status: 'SIMULATED',
    providerMessageId: null,
    isDemoMode: true,
  };

  if (params.sendSms) {
    try {
      smsResult = await dispatchSms({
        mobile: params.mobile,
        message: localizedMessage,
      });
    } catch (err) {
      smsResult = {
        provider: 'DEMO',
        status: 'FAILED',
        providerMessageId: null,
        isDemoMode: false,
        failureReason: err instanceof Error ? err.message : 'SMS dispatch error',
      };
    }
  }

  const notification = await prisma.notification.create({
    data: {
      farmerId: params.farmerId,
      bookingId: params.bookingId ?? null,
      eventType: params.eventType,
      messageEn: params.content.messageEn,
      messageTe: params.content.messageTe,
      messageHi: params.content.messageHi,
      localizedMessage,
      preferredLanguage: params.preferredLanguage,
      channel: params.sendSms ? 'SMS' : 'IN_APP',
      provider: smsResult.provider,
      providerMessageId: smsResult.providerMessageId,
      deliveryStatus: params.sendSms ? smsResult.status : 'SIMULATED',
      failureReason: smsResult.failureReason ?? null,
      dedupKey: params.dedupKey ?? null,
    },
  });

  return notification;
}

export async function retryFailedNotification(notificationId: string) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: { farmer: { include: { user: true } } },
  });
  if (!existing) {
    throw new Error('Notification not found');
  }
  if (existing.deliveryStatus !== 'FAILED') {
    throw new Error('Only FAILED notifications can be retried');
  }
  if (existing.retryCount >= 3) {
    throw new Error('Maximum retry attempts reached');
  }

  const smsResult = await dispatchSms({
    mobile: existing.farmer.user.mobile,
    message: existing.localizedMessage,
  });

  return prisma.notification.update({
    where: { id: notificationId },
    data: {
      provider: smsResult.provider,
      providerMessageId: smsResult.providerMessageId,
      deliveryStatus: smsResult.status,
      failureReason: smsResult.failureReason ?? null,
      retryCount: { increment: 1 },
    },
  });
}
