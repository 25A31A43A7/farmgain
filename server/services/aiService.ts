import { env, isGeminiConfigured } from '../config/env.js';
import { prisma } from '../utils/prisma.js';
import { discoverCentres } from './slotService.js';
import type { SupportedLanguage } from '../utils/helpers.js';
import type { AuthUser } from '../middleware/auth.js';

interface KisanMitraContext {
  user: AuthUser | null;
  commodities: Array<{
    code: string;
    nameEn: string;
    nameTe: string;
    nameHi: string;
    mspPerQuintal: number;
    maxMoisturePct: number;
    activeSeason: string;
  }>;
  centres: Array<{
    nameEn: string;
    nameTe: string;
    nameHi: string;
    centreType: string;
    district: string;
    operationalStatus: string;
    distanceKm: number | null;
    estimatedQueueMinutes: number;
    remainingDailyQtl: number;
    availableSlotsCount: number;
  }>;
  farmerBookings: Array<{
    bookingToken: string;
    status: string;
    procurementStatus: string;
    bookingDate: string;
    slotWindow: string;
    quantityQuintals: number;
    estimatedPayoutInr: number;
    centreName: string;
    commodityName: string;
  }>;
  pendingProposalsCount: number;
  unreadNotificationsCount: number;
}

async function gatherAuthorizedContext(params: {
  user: AuthUser | null;
  lat?: number;
  lng?: number;
}): Promise<KisanMitraContext> {
  const commoditiesRaw = await prisma.commodity.findMany({
    where: { isActive: true },
    include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } },
  });

  const commodities = commoditiesRaw.map((c) => ({
    code: c.code,
    nameEn: c.nameEn,
    nameTe: c.nameTe,
    nameHi: c.nameHi,
    mspPerQuintal: c.mspRecords[0]?.mspPerQuintal ?? 0,
    maxMoisturePct: c.maxMoisturePct,
    activeSeason: c.activeSeason,
  }));

  let lat = params.lat;
  let lng = params.lng;

  let farmerBookings: KisanMitraContext['farmerBookings'] = [];
  let pendingProposalsCount = 0;
  let unreadNotificationsCount = 0;

  if (params.user?.role === 'FARMER' && params.user.farmerProfileId) {
    const profile = await prisma.farmerProfile.findUnique({
      where: { id: params.user.farmerProfileId },
    });
    if (profile && lat === undefined && lng === undefined && profile.latitude && profile.longitude) {
      lat = profile.latitude;
      lng = profile.longitude;
    }

    const bookings = await prisma.booking.findMany({
      where: { farmerId: params.user.farmerProfileId },
      include: { centre: true, commodity: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    farmerBookings = bookings.map((b) => ({
      bookingToken: b.bookingToken,
      status: b.status,
      procurementStatus: b.procurementStatus,
      bookingDate: b.bookingDate,
      slotWindow: b.slotWindow,
      quantityQuintals: b.quantityQuintals,
      estimatedPayoutInr: b.estimatedPayoutInr,
      centreName: b.centre.nameEn,
      commodityName: b.commodity.nameEn,
    }));

    pendingProposalsCount = await prisma.reschedulingProposal.count({
      where: { farmerId: params.user.farmerProfileId, status: 'PENDING' },
    });
    unreadNotificationsCount = await prisma.notification.count({
      where: { farmerId: params.user.farmerProfileId, isRead: false },
    });
  }

  const centresRaw = await discoverCentres({ lat, lng, onlyVerified: true });
  const centres = centresRaw.slice(0, 6).map((c) => ({
    nameEn: c.nameEn,
    nameTe: c.nameTe,
    nameHi: c.nameHi,
    centreType: c.centreType,
    district: c.district,
    operationalStatus: c.operationalStatus,
    distanceKm: c.distanceKm,
    estimatedQueueMinutes: c.estimatedQueueMinutes,
    remainingDailyQtl: c.remainingDailyQtl,
    availableSlotsCount: c.availableSlotsCount,
  }));

  return {
    user: params.user,
    commodities,
    centres,
    farmerBookings,
    pendingProposalsCount,
    unreadNotificationsCount,
  };
}

function buildFallbackResponse(
  message: string,
  language: SupportedLanguage,
  ctx: KisanMitraContext
): string {
  const q = message.toLowerCase();

  // Check if user is asking about bookings / tokens / status / slots
  const wantsBooking =
    /token|booking|slot|status|pass|reschedul|prepon|postpon|బుకింగ్|టోకెన్|స్లాట్|बुकिंग|टोकन|स्लॉट/.test(
      q
    );
  const wantsMsp =
    /msp|price|rate|payout|quintal|bag|maund|paddy|maize|gram|ధర|ఎంఎస్‌పి|వరి|మొక్కజొన్న|मूल्य|एमएसपी|धान|मक्का/.test(
      q
    );
  const wantsCentres =
    /centre|center|depot|near|distance|queue|capacity|apmc|pacs|rbk|కేంద్రం|దూరం|క్యూ|केंद्र|दूरी|कतार/.test(
      q
    );

  if (wantsBooking) {
    if (!ctx.user || ctx.user.role !== 'FARMER') {
      if (language === 'te-IN') {
        return 'నమస్కారం! నేను FarmGain లోని కిసాన్ మిత్ర సహాయకుడిని. మీ బుకింగ్ టోకెన్, స్లాట్ మార్పులు లేదా నోటిఫికేషన్ వివరాలు చూడటానికి దయచేసి మీ రైతు ఖాతాతో లాగిన్ అవ్వండి.';
      }
      if (language === 'hi-IN') {
        return 'नमस्ते! मैं FarmGain का किसान मित्र सहायक हूँ। अपने बुकिंग टोकन, स्लॉट बदलाव या नोटिफिकेशन की जानकारी देखने के लिए कृपया अपने किसान खाते से लॉग इन करें।';
      }
      return 'Hello! I am Kisan Mitra on FarmGain. Please log in with your Farmer account so I can securely check your booking tokens, slot availability, and rescheduling alerts.';
    }

    if (ctx.farmerBookings.length === 0) {
      if (language === 'te-IN') {
        return `నమస్కారం ${ctx.user.fullName} గారు, ప్రస్తుతం మీకు ఎటువంటి బుకింగ్స్ లేవు. సమీప కొనుగోలు కేంద్రాన్ని ఎంచుకుని స్లాట్ బుక్ చేసుకోవచ్చు.`;
      }
      if (language === 'hi-IN') {
        return `नमस्ते ${ctx.user.fullName} जी, अभी आपकी कोई सक्रिय बुकिंग नहीं है। आप नजदीकी खरीद केंद्र चुनकर स्मार्ट स्लॉट बुक कर सकते हैं।`;
      }
      return `Hello ${ctx.user.fullName}, you currently have no bookings in FarmGain. You can select a nearby procurement centre and reserve a 2-hour slot anytime.`;
    }

    const latest = ctx.farmerBookings[0];
    if (language === 'te-IN') {
      return `FarmGain కిసాన్ మిత్ర: మీ తాజా బుకింగ్ టోకెన్ ${latest.bookingToken} (${latest.commodityName}, ${latest.quantityQuintals} క్వింటాళ్ళు) — ${latest.centreName}, తేదీ ${latest.bookingDate}, సమయం ${latest.slotWindow}. స్థితి: ${latest.status} (కొనుగోలు: ${latest.procurementStatus}). పెండింగ్ స్లాట్ ప్రతిపాదనలు: ${ctx.pendingProposalsCount}, చదవని అలర్ట్లు: ${ctx.unreadNotificationsCount}.`;
    }
    if (language === 'hi-IN') {
      return `FarmGain किसान मित्र: आपका नवीनतम बुकिंग टोकन ${latest.bookingToken} (${latest.commodityName}, ${latest.quantityQuintals} क्विंटल) — ${latest.centreName}, तारीख ${latest.bookingDate}, समय ${latest.slotWindow}। स्थिति: ${latest.status} (खरीद चरण: ${latest.procurementStatus})। लंबित स्लॉट प्रस्ताव: ${ctx.pendingProposalsCount}, अपठित अलर्ट: ${ctx.unreadNotificationsCount}।`;
    }
    return `FarmGain Kisan Mitra: Your latest booking is Token ${latest.bookingToken} (${latest.commodityName}, ${latest.quantityQuintals} Qtl) at ${latest.centreName} on ${latest.bookingDate} (${latest.slotWindow}). Status: ${latest.status} | Procurement stage: ${latest.procurementStatus}. Pending rescheduling proposals: ${ctx.pendingProposalsCount} | Unread notifications: ${ctx.unreadNotificationsCount}.`;
  }

  if (wantsMsp) {
    const summary = ctx.commodities
      .map((c) => {
        const name = language === 'te-IN' ? c.nameTe : language === 'hi-IN' ? c.nameHi : c.nameEn;
        return `${name}: ₹${c.mspPerQuintal}/Qtl (Max moisture ${c.maxMoisturePct}%)`;
      })
      .join('; ');

    if (language === 'te-IN') {
      return `FarmGain డెమో నమూనా MSP ధరలు (క్వింటాల్‌కు): ${summary}. గమనిక: ఇవి డెమో ప్రదర్శన విలువలు మాత్రమే; తుది చెల్లింపు నాణ్యత మరియు తేమ పరీక్షకు లోబడి ఉంటుంది.`;
    }
    if (language === 'hi-IN') {
      return `FarmGain डेमो नमूना MSP दरें (प्रति क्विंटल): ${summary}। नोट: ये केवल प्रदर्शन मूल्य हैं; अंतिम भुगतान गुणवत्ता और नमी जांच पर निर्भर करता है।`;
    }
    return `FarmGain sample demo MSP rates (per quintal): ${summary}. Note: These are clearly labelled demonstration rates; final payout is subject to weighbridge quality & moisture inspection.`;
  }

  if (wantsCentres) {
    const top = ctx.centres.slice(0, 3);
    const list = top
      .map((c) => {
        const name = language === 'te-IN' ? c.nameTe : language === 'hi-IN' ? c.nameHi : c.nameEn;
        const dist = c.distanceKm !== null ? `${c.distanceKm} km` : c.district;
        return `${name} (${c.centreType}, ${dist}, status: ${c.operationalStatus}, est. queue: ${c.estimatedQueueMinutes}m, open slots: ${c.availableSlotsCount}, remaining capacity: ${c.remainingDailyQtl} Qtl)`;
      })
      .join(' | ');

    if (language === 'te-IN') {
      return `FarmGain సమీప కొనుగోలు కేంద్రాలు: ${list}.`;
    }
    if (language === 'hi-IN') {
      return `FarmGain के नजदीकी खरीद केंद्र: ${list}।`;
    }
    return `Top recommended FarmGain procurement centres: ${list}.`;
  }

  // General helpful greeting / guidance
  if (language === 'te-IN') {
    return 'నమస్కారం! నేను FarmGain లోని కిసాన్ మిత్ర AI సహాయకుడిని. సమీప కొనుగోలు కేంద్రాలు, డెమో MSP ధరలు, పరిమాణ మార్పిడి, మీ బుకింగ్ టోకెన్ స్థితి, లేదా ముందు స్లాట్ అలర్ట్ల గురించి నన్ను అడగవచ్చు.';
  }
  if (language === 'hi-IN') {
    return 'नमस्ते! मैं FarmGain का किसान मित्र AI सहायक हूँ। आप मुझसे नजदीकी खरीद केंद्रों, डेमो MSP दरों, मात्रा रूपांतरण, अपने बुकिंग टोकन की स्थिति, या स्लॉट बदलाव के बारे में पूछ सकते हैं।';
  }
  return 'Hello! I am Kisan Mitra, your agricultural procurement assistant inside FarmGain. Ask me about nearby procurement centres, demo MSP rates, unit conversions, your booking token status, or smart slot rescheduling.';
}

export async function askKisanMitra(params: {
  message: string;
  language: SupportedLanguage;
  user: AuthUser | null;
  lat?: number;
  lng?: number;
}) {
  const ctx = await gatherAuthorizedContext({
    user: params.user,
    lat: params.lat,
    lng: params.lng,
  });

  if (!isGeminiConfigured()) {
    return {
      reply: buildFallbackResponse(params.message, params.language, ctx),
      mode: 'DEMO_FALLBACK' as const,
      language: params.language,
    };
  }

  try {
    const langName =
      params.language === 'te-IN'
        ? 'Telugu (తెలుగు)'
        : params.language === 'hi-IN'
          ? 'Hindi (हिन्दी)'
          : 'English';

    const systemPrompt = `You are "Kisan Mitra", the official AI assistant inside the "FarmGain" agricultural procurement platform.
Strict Rules:
1. Always refer to the platform strictly as "FarmGain" (never any other name).
2. Respond clearly and politely in ${langName}.
3. Use ONLY the verified authorized data provided in JSON below. Never fabricate MSP prices, distances, queue times, or booking statuses.
4. Clearly note that MSP rates and centre metrics in demo mode are demonstration figures subject to physical quality inspection.
5. Never reveal passwords, Aadhaar, or bank details.

Authorized FarmGain Context:
${JSON.stringify({
  authenticatedRole: ctx.user?.role ?? 'GUEST',
  farmerName: ctx.user?.fullName ?? null,
  commoditiesSampleMsp: ctx.commodities,
  recommendedCentres: ctx.centres,
  farmerBookings: ctx.farmerBookings,
  pendingProposalsCount: ctx.pendingProposalsCount,
  unreadNotificationsCount: ctx.unreadNotificationsCount,
})}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\nFarmer question: ${params.message}` }],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 450,
          },
        }),
      }
    );

    if (!resp.ok) {
      throw new Error(`Gemini HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error('Empty Gemini response');
    }

    return {
      reply: text,
      mode: 'GEMINI_LIVE' as const,
      language: params.language,
    };
  } catch (err) {
    console.warn('[KisanMitra] Gemini unavailable, using deterministic fallback:', err);
    return {
      reply: buildFallbackResponse(params.message, params.language, ctx),
      mode: 'DEMO_FALLBACK' as const,
      language: params.language,
    };
  }
}
