import { prisma } from '../utils/prisma.js';
import { calculateDistanceKm, formatTimeWindowLabel, parseSlotStartHour, } from '../utils/helpers.js';
import { buildProposalMessages, buildSimpleEventMessages, createAndDispatchNotification, } from './notificationService.js';
import { recordAuditLog } from '../utils/audit.js';
/**
 * Releases expired PENDING rescheduling proposal holds safely inside a transaction or standalone.
 */
export async function expireStaleProposals() {
    const now = new Date();
    const expired = await prisma.reschedulingProposal.findMany({
        where: {
            status: 'PENDING',
            expiresAt: { lte: now },
        },
    });
    if (expired.length === 0)
        return 0;
    let count = 0;
    for (const prop of expired) {
        await prisma.$transaction(async (tx) => {
            const fresh = await tx.reschedulingProposal.findUnique({ where: { id: prop.id } });
            if (!fresh || fresh.status !== 'PENDING')
                return;
            await tx.reschedulingProposal.update({
                where: { id: prop.id },
                data: { status: 'EXPIRED', respondedAt: now },
            });
            const slot = await tx.slot.findUnique({ where: { id: fresh.proposedSlotId } });
            if (slot) {
                await tx.slot.update({
                    where: { id: slot.id },
                    data: {
                        heldVehicles: Math.max(0, slot.heldVehicles - fresh.holdVehicles),
                        heldQuantityQtl: Math.max(0, Math.round((slot.heldQuantityQtl - fresh.holdQuantityQtl) * 100) / 100),
                    },
                });
            }
            count += 1;
        });
    }
    return count;
}
/**
 * Generates configured 2-hour (or centre-configured) slot windows for a given centre and date if missing.
 */
export async function ensureSlotsForCentreDate(centreId, date) {
    const centre = await prisma.procurementCentre.findUnique({ where: { id: centreId } });
    if (!centre)
        throw new Error('Procurement centre not found');
    const existing = await prisma.slot.findMany({
        where: { centreId, date },
        orderBy: { windowStart: 'asc' },
    });
    if (existing.length > 0)
        return existing;
    const stepHours = Math.max(1, Math.round(centre.slotDurationMinutes / 60));
    const created = [];
    for (let h = centre.openHour; h + stepHours <= centre.closeHour; h += stepHours) {
        const start = `${String(h).padStart(2, '0')}:00`;
        const end = `${String(h + stepHours).padStart(2, '0')}:00`;
        const label = formatTimeWindowLabel(start, end);
        const defaultStatus = centre.operationalStatus === 'MAINTENANCE' ? 'MAINTENANCE' : 'AVAILABLE';
        const slot = await prisma.slot.create({
            data: {
                centreId,
                date,
                windowStart: start,
                windowEnd: end,
                label,
                status: defaultStatus,
                maxVehicles: centre.maxVehiclesPerSlot,
                maxQuantityQtl: centre.maxQtyPerSlotQtl,
            },
        });
        created.push(slot);
    }
    return created;
}
export function getSlotRemainingCapacity(slot) {
    const remainingVehicles = Math.max(0, slot.maxVehicles - slot.bookedVehicles - slot.heldVehicles);
    const remainingQuantityQtl = Math.max(0, Math.round((slot.maxQuantityQtl - slot.bookedQuantityQtl - slot.heldQuantityQtl) * 100) / 100);
    const isAvailable = slot.status === 'AVAILABLE' && remainingVehicles > 0 && remainingQuantityQtl > 0;
    return { remainingVehicles, remainingQuantityQtl, isAvailable };
}
/**
 * Recommends procurement centres scored by distance, capacity, queue time, operational status,
 * commodity eligibility, and slot availability.
 */
export async function discoverCentres(params) {
    await expireStaleProposals();
    const centres = await prisma.procurementCentre.findMany({
        where: {
            ...(params.onlyVerified !== false ? { verificationStatus: 'VERIFIED' } : {}),
            ...(params.centreType && params.centreType !== 'ALL'
                ? { centreType: params.centreType }
                : {}),
        },
        orderBy: { nameEn: 'asc' },
    });
    const targetDate = params.date || new Date().toISOString().slice(0, 10);
    const enriched = await Promise.all(centres.map(async (c) => {
        const acceptedCodes = JSON.parse(c.acceptedCommoditiesJson || '[]');
        const commodityEligible = !params.commodityCode || acceptedCodes.includes(params.commodityCode);
        const slots = await ensureSlotsForCentreDate(c.id, targetDate);
        const availableSlotsCount = slots.filter((s) => getSlotRemainingCapacity(s).isAvailable).length;
        const remainingDailyQtl = Math.max(0, Math.round((c.dailyIntakeCapacityQtl - c.currentIntakeQtl) * 100) / 100);
        const distanceKm = typeof params.lat === 'number' && typeof params.lng === 'number'
            ? calculateDistanceKm(params.lat, params.lng, c.latitude, c.longitude)
            : null;
        // Smart score: higher is better
        let score = 100;
        if (distanceKm !== null)
            score -= Math.min(distanceKm * 0.6, 50);
        if (c.operationalStatus === 'OPEN')
            score += 25;
        else if (c.operationalStatus === 'CONGESTED')
            score -= 15;
        else
            score -= 60;
        if (!commodityEligible)
            score -= 80;
        if (availableSlotsCount > 0)
            score += Math.min(availableSlotsCount * 4, 20);
        else
            score -= 40;
        score += Math.min((remainingDailyQtl / Math.max(1, c.dailyIntakeCapacityQtl)) * 20, 20);
        score -= Math.min(c.estimatedQueueMinutes * 0.3, 25);
        return {
            ...c,
            acceptedCommodities: acceptedCodes,
            distanceKm,
            remainingDailyQtl,
            availableSlotsCount,
            recommendationScore: Math.round(score * 10) / 10,
            commodityEligible,
        };
    }));
    const filtered = enriched.filter((item) => {
        if (params.search) {
            const q = params.search.toLowerCase();
            const match = item.nameEn.toLowerCase().includes(q) ||
                item.nameTe.toLowerCase().includes(q) ||
                item.nameHi.toLowerCase().includes(q) ||
                item.district.toLowerCase().includes(q) ||
                item.address.toLowerCase().includes(q) ||
                item.code.toLowerCase().includes(q);
            if (!match)
                return false;
        }
        return true;
    });
    return filtered.sort((a, b) => b.recommendationScore - a.recommendationScore);
}
/**
 * Transactionally accepts a PENDING rescheduling proposal.
 * Strict order: validate ownership -> validate expiry & status -> verify destination capacity
 * -> reserve destination slot -> release original slot -> update booking -> mark proposal ACCEPTED -> audit -> notify.
 */
export async function acceptReschedulingProposal(params) {
    await expireStaleProposals();
    const result = await prisma.$transaction(async (tx) => {
        const proposal = await tx.reschedulingProposal.findUnique({
            where: { id: params.proposalId },
            include: {
                booking: {
                    include: {
                        farmer: { include: { user: true } },
                        centre: true,
                    },
                },
                originalSlot: true,
                proposedSlot: true,
            },
        });
        if (!proposal) {
            throw new Error('Rescheduling proposal not found.');
        }
        if (params.actorRole === 'FARMER' &&
            params.farmerProfileId &&
            proposal.farmerId !== params.farmerProfileId) {
            throw new Error('Unauthorized: this rescheduling proposal belongs to another farmer.');
        }
        if (proposal.status !== 'PENDING') {
            throw new Error(`Proposal can no longer be accepted (current status: ${proposal.status}).`);
        }
        if (proposal.expiresAt <= new Date()) {
            await tx.reschedulingProposal.update({
                where: { id: proposal.id },
                data: { status: 'EXPIRED', respondedAt: new Date() },
            });
            await tx.slot.update({
                where: { id: proposal.proposedSlotId },
                data: {
                    heldVehicles: Math.max(0, proposal.proposedSlot.heldVehicles - proposal.holdVehicles),
                    heldQuantityQtl: Math.max(0, Math.round((proposal.proposedSlot.heldQuantityQtl - proposal.holdQuantityQtl) * 100) / 100),
                },
            });
            throw new Error('This rescheduling proposal has expired and its temporary hold was released.');
        }
        if (!['CONFIRMED', 'RESCHEDULED', 'PENDING'].includes(proposal.booking.status)) {
            throw new Error(`Booking in status ${proposal.booking.status} cannot be rescheduled.`);
        }
        // Re-read fresh destination slot inside transaction
        const destSlot = await tx.slot.findUnique({ where: { id: proposal.proposedSlotId } });
        const origSlot = await tx.slot.findUnique({ where: { id: proposal.originalSlotId } });
        if (!destSlot || !origSlot) {
            throw new Error('Original or destination slot no longer exists.');
        }
        if (destSlot.status === 'MAINTENANCE' || destSlot.status === 'CLOSED') {
            throw new Error(`Destination slot is currently ${destSlot.status}.`);
        }
        // Check destination slot capacity accounting for this proposal's temporary hold
        const effectiveHeldVehicles = Math.max(0, destSlot.heldVehicles - proposal.holdVehicles);
        const effectiveHeldQty = Math.max(0, destSlot.heldQuantityQtl - proposal.holdQuantityQtl);
        const neededQty = proposal.booking.quantityQuintals;
        if (destSlot.bookedVehicles + effectiveHeldVehicles + 1 > destSlot.maxVehicles ||
            destSlot.bookedQuantityQtl + effectiveHeldQty + neededQty > destSlot.maxQuantityQtl) {
            throw new Error('Destination slot no longer has sufficient capacity.');
        }
        // Step 5: Reserve destination capacity & convert hold to booked
        const newDestBookedVehicles = destSlot.bookedVehicles + 1;
        const newDestBookedQty = Math.round((destSlot.bookedQuantityQtl + neededQty) * 100) / 100;
        const destNowFull = newDestBookedVehicles >= destSlot.maxVehicles || newDestBookedQty >= destSlot.maxQuantityQtl;
        await tx.slot.update({
            where: { id: destSlot.id },
            data: {
                bookedVehicles: newDestBookedVehicles,
                bookedQuantityQtl: newDestBookedQty,
                heldVehicles: effectiveHeldVehicles,
                heldQuantityQtl: Math.round(effectiveHeldQty * 100) / 100,
                status: destNowFull ? 'FULL' : 'AVAILABLE',
            },
        });
        // Step 6: Release original slot capacity ONLY AFTER destination is secured
        const newOrigBookedVehicles = Math.max(0, origSlot.bookedVehicles - 1);
        const newOrigBookedQty = Math.max(0, Math.round((origSlot.bookedQuantityQtl - neededQty) * 100) / 100);
        await tx.slot.update({
            where: { id: origSlot.id },
            data: {
                bookedVehicles: newOrigBookedVehicles,
                bookedQuantityQtl: newOrigBookedQty,
                status: origSlot.status === 'FULL' && newOrigBookedVehicles < origSlot.maxVehicles
                    ? 'AVAILABLE'
                    : origSlot.status,
            },
        });
        // Step 7: Update booking
        const updatedBooking = await tx.booking.update({
            where: { id: proposal.bookingId },
            data: {
                slotId: destSlot.id,
                bookingDate: destSlot.date,
                slotWindow: destSlot.label,
                status: 'RESCHEDULED',
            },
            include: {
                centre: true,
                commodity: true,
                farmer: { include: { user: true } },
            },
        });
        // Step 8: Mark proposal ACCEPTED
        const updatedProposal = await tx.reschedulingProposal.update({
            where: { id: proposal.id },
            data: {
                status: 'ACCEPTED',
                respondedAt: new Date(),
            },
        });
        return { updatedBooking, updatedProposal, origSlot, destSlot };
    });
    await recordAuditLog({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: 'RESCHEDULING_PROPOSAL_ACCEPTED',
        entityType: 'ReschedulingProposal',
        entityId: params.proposalId,
        details: {
            bookingId: result.updatedBooking.id,
            bookingToken: result.updatedBooking.bookingToken,
            fromSlot: result.origSlot.label,
            toSlot: result.destSlot.label,
        },
    });
    // Step 10: Send confirmation notification (non-blocking for transaction integrity)
    const user = result.updatedBooking.farmer.user;
    const centre = result.updatedBooking.centre;
    await createAndDispatchNotification({
        farmerId: result.updatedBooking.farmerId,
        bookingId: result.updatedBooking.id,
        eventType: 'PROPOSAL_ACCEPTED',
        preferredLanguage: user.preferredLanguage,
        mobile: user.mobile,
        sendSms: result.updatedBooking.smsConsent,
        dedupKey: `proposal-accepted-${params.proposalId}`,
        content: buildSimpleEventMessages({
            eventType: 'PROPOSAL_ACCEPTED',
            token: result.updatedBooking.bookingToken,
            detailEn: `Your slot change at ${centre.nameEn} is confirmed for ${result.destSlot.date} (${result.destSlot.label}).`,
            detailTe: `${centre.nameTe} లో మీ స్లాట్ మార్పు ${result.destSlot.date} (${result.destSlot.label}) కు నిర్ధారించబడింది.`,
            detailHi: `${centre.nameHi} में आपका स्लॉट परिवर्तन ${result.destSlot.date} (${result.destSlot.label}) के लिए कन्फर्म हो गया है।`,
        }),
    });
    return result;
}
export async function declineReschedulingProposal(params) {
    await expireStaleProposals();
    const updated = await prisma.$transaction(async (tx) => {
        const proposal = await tx.reschedulingProposal.findUnique({
            where: { id: params.proposalId },
            include: {
                proposedSlot: true,
                booking: { include: { farmer: { include: { user: true } }, centre: true } },
            },
        });
        if (!proposal)
            throw new Error('Rescheduling proposal not found.');
        if (params.actorRole === 'FARMER' &&
            params.farmerProfileId &&
            proposal.farmerId !== params.farmerProfileId) {
            throw new Error('Unauthorized: proposal belongs to another farmer.');
        }
        if (proposal.status !== 'PENDING') {
            throw new Error(`Proposal is already ${proposal.status}.`);
        }
        await tx.slot.update({
            where: { id: proposal.proposedSlotId },
            data: {
                heldVehicles: Math.max(0, proposal.proposedSlot.heldVehicles - proposal.holdVehicles),
                heldQuantityQtl: Math.max(0, Math.round((proposal.proposedSlot.heldQuantityQtl - proposal.holdQuantityQtl) * 100) / 100),
            },
        });
        return tx.reschedulingProposal.update({
            where: { id: proposal.id },
            data: { status: 'DECLINED', respondedAt: new Date() },
            include: {
                booking: { include: { farmer: { include: { user: true } }, centre: true } },
                originalSlot: true,
            },
        });
    });
    await recordAuditLog({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: 'RESCHEDULING_PROPOSAL_DECLINED',
        entityType: 'ReschedulingProposal',
        entityId: params.proposalId,
        details: { bookingToken: updated.booking.bookingToken },
    });
    const user = updated.booking.farmer.user;
    await createAndDispatchNotification({
        farmerId: updated.farmerId,
        bookingId: updated.bookingId,
        eventType: 'PROPOSAL_DECLINED',
        preferredLanguage: user.preferredLanguage,
        mobile: user.mobile,
        sendSms: false,
        dedupKey: `proposal-declined-${params.proposalId}`,
        content: buildSimpleEventMessages({
            eventType: 'PROPOSAL_DECLINED',
            token: updated.booking.bookingToken,
            detailEn: `You kept your original slot (${updated.originalSlot.label}) at ${updated.booking.centre.nameEn}.`,
            detailTe: `మీరు ${updated.booking.centre.nameTe} వద్ద మీ అసలు స్లాట్ (${updated.originalSlot.label}) ను ఉంచుకున్నారు.`,
            detailHi: `आपने ${updated.booking.centre.nameHi} पर अपना मूल स्लॉट (${updated.originalSlot.label}) बनाए रखा है।`,
        }),
    });
    return updated;
}
/**
 * Creates a rescheduling proposal with a temporary reservation hold on proposedSlotId.
 */
export async function createProposalWithHold(params) {
    await expireStaleProposals();
    const expiresAt = new Date(Date.now() + (params.expiresInMinutes ?? 120) * 60 * 1000);
    const created = await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.findUnique({
            where: { id: params.bookingId },
            include: {
                slot: true,
                centre: true,
                farmer: { include: { user: true, preference: true } },
            },
        });
        if (!booking)
            throw new Error('Booking not found.');
        if (!['CONFIRMED', 'RESCHEDULED'].includes(booking.status)) {
            throw new Error(`Cannot propose rescheduling for booking in status ${booking.status}.`);
        }
        if (booking.slotId === params.proposedSlotId) {
            throw new Error('Proposed slot must differ from current booking slot.');
        }
        const destSlot = await tx.slot.findUnique({ where: { id: params.proposedSlotId } });
        if (!destSlot)
            throw new Error('Proposed slot not found.');
        if (destSlot.centreId !== booking.centreId) {
            throw new Error('Proposed slot must belong to the same procurement centre.');
        }
        if (destSlot.status !== 'AVAILABLE') {
            throw new Error(`Proposed slot is not available (status: ${destSlot.status}).`);
        }
        const rem = getSlotRemainingCapacity(destSlot);
        if (rem.remainingVehicles < 1 || rem.remainingQuantityQtl < booking.quantityQuintals) {
            throw new Error('Proposed slot does not have enough remaining capacity.');
        }
        // Avoid duplicate active proposals for same booking & target slot
        const dup = await tx.reschedulingProposal.findFirst({
            where: {
                bookingId: booking.id,
                proposedSlotId: destSlot.id,
                status: 'PENDING',
            },
        });
        if (dup)
            throw new Error('An active proposal already exists for this booking and slot.');
        // Place temporary hold on destination slot
        await tx.slot.update({
            where: { id: destSlot.id },
            data: {
                heldVehicles: destSlot.heldVehicles + 1,
                heldQuantityQtl: Math.round((destSlot.heldQuantityQtl + booking.quantityQuintals) * 100) / 100,
            },
        });
        const proposal = await tx.reschedulingProposal.create({
            data: {
                bookingId: booking.id,
                farmerId: booking.farmerId,
                centreId: booking.centreId,
                originalSlotId: booking.slotId,
                proposedSlotId: destSlot.id,
                proposalType: params.proposalType,
                reason: params.reason,
                status: 'PENDING',
                holdVehicles: 1,
                holdQuantityQtl: booking.quantityQuintals,
                isForcedEmergency: Boolean(params.isForcedEmergency),
                expiresAt,
                proposedByUserId: params.proposedByUserId ?? null,
            },
            include: {
                booking: true,
                originalSlot: true,
                proposedSlot: true,
                centre: true,
            },
        });
        return { proposal, booking, origSlot: booking.slot, destSlot };
    });
    // Check if farmer explicitly enabled automatic rescheduling
    const pref = created.booking.farmer.preference;
    const shiftHours = Math.abs(parseSlotStartHour(created.origSlot.windowStart) -
        parseSlotStartHour(created.destSlot.windowStart));
    const canAutoApply = Boolean(pref?.autoRescheduleEnabled) &&
        ((params.proposalType === 'PREPONEMENT' && Boolean(pref?.allowPreponement)) ||
            (params.proposalType === 'POSTPONEMENT' && Boolean(pref?.allowPostponement))) &&
        shiftHours <= (pref?.maxShiftHours ?? 4);
    if (canAutoApply) {
        await acceptReschedulingProposal({
            proposalId: created.proposal.id,
            actorUserId: params.proposedByUserId ?? created.booking.farmer.userId,
            actorRole: 'SYSTEM_AUTO_PREF',
        });
        await prisma.reschedulingProposal.update({
            where: { id: created.proposal.id },
            data: { status: 'AUTO_APPLIED' },
        });
    }
    const user = created.booking.farmer.user;
    await createAndDispatchNotification({
        farmerId: created.booking.farmerId,
        bookingId: created.booking.id,
        eventType: params.proposalType === 'PREPONEMENT' ? 'SLOT_PREPONEMENT' : 'SLOT_POSTPONEMENT',
        preferredLanguage: user.preferredLanguage,
        mobile: user.mobile,
        sendSms: created.booking.smsConsent && (pref?.smsNotificationsEnabled ?? true),
        dedupKey: `proposal-created-${created.proposal.id}`,
        content: buildProposalMessages({
            proposalType: params.proposalType,
            token: created.booking.bookingToken,
            centreNameEn: created.booking.centre.nameEn,
            centreNameTe: created.booking.centre.nameTe,
            centreNameHi: created.booking.centre.nameHi,
            oldWindow: created.origSlot.label,
            newWindow: created.destSlot.label,
            date: created.destSlot.date,
            reason: params.reason,
            autoApplied: canAutoApply,
        }),
    });
    return created.proposal;
}
/**
 * Event-driven preponement check: triggered when a booking is cancelled or capacity opens up.
 * Never uses randomness; deterministically matches earlier available slots to later bookings.
 */
export async function runEventDrivenPreponementCheck(params) {
    await expireStaleProposals();
    const slots = await prisma.slot.findMany({
        where: { centreId: params.centreId, date: params.date },
        orderBy: { windowStart: 'asc' },
    });
    const proposalsCreated = [];
    const eligibleBookings = await prisma.booking.findMany({
        where: {
            centreId: params.centreId,
            bookingDate: params.date,
            status: { in: ['CONFIRMED', 'RESCHEDULED'] },
        },
        include: { slot: true },
        orderBy: { createdAt: 'asc' },
    });
    for (const booking of eligibleBookings) {
        const existingPending = await prisma.reschedulingProposal.findFirst({
            where: { bookingId: booking.id, status: 'PENDING' },
        });
        if (existingPending)
            continue;
        const currentHour = parseSlotStartHour(booking.slot.windowStart);
        const earlierSlot = slots.find((s) => {
            const sHour = parseSlotStartHour(s.windowStart);
            if (sHour >= currentHour)
                return false;
            const rem = getSlotRemainingCapacity(s);
            return rem.isAvailable && rem.remainingVehicles >= 1 && rem.remainingQuantityQtl >= booking.quantityQuintals;
        });
        if (earlierSlot) {
            try {
                const prop = await createProposalWithHold({
                    bookingId: booking.id,
                    proposedSlotId: earlierSlot.id,
                    proposalType: 'PREPONEMENT',
                    reason: params.triggerReason,
                    expiresInMinutes: 120,
                    proposedByUserId: params.actorUserId ?? null,
                });
                proposalsCreated.push(prop);
                // Update local copy of slot held counts so loop remains accurate
                earlierSlot.heldVehicles += 1;
                earlierSlot.heldQuantityQtl += booking.quantityQuintals;
            }
            catch {
                // Skip if concurrently filled
            }
        }
    }
    return proposalsCreated;
}
/**
 * Event-driven postponement generator: when a slot hits congestion or maintenance,
 * proposes later available slots for impacted bookings.
 */
export async function runPostponementForSlot(params) {
    await expireStaleProposals();
    const targetSlot = await prisma.slot.findUnique({ where: { id: params.slotId } });
    if (!targetSlot)
        throw new Error('Slot not found.');
    const allSlotsOnDate = await prisma.slot.findMany({
        where: { centreId: targetSlot.centreId, date: targetSlot.date },
        orderBy: { windowStart: 'asc' },
    });
    const targetHour = parseSlotStartHour(targetSlot.windowStart);
    const impactedBookings = await prisma.booking.findMany({
        where: {
            slotId: targetSlot.id,
            status: { in: ['CONFIRMED', 'RESCHEDULED'] },
        },
        orderBy: { createdAt: 'asc' },
    });
    const created = [];
    for (const booking of impactedBookings) {
        const laterSlot = allSlotsOnDate.find((s) => {
            const sHour = parseSlotStartHour(s.windowStart);
            if (sHour <= targetHour)
                return false;
            const rem = getSlotRemainingCapacity(s);
            return rem.isAvailable && rem.remainingVehicles >= 1 && rem.remainingQuantityQtl >= booking.quantityQuintals;
        });
        if (laterSlot) {
            try {
                const prop = await createProposalWithHold({
                    bookingId: booking.id,
                    proposedSlotId: laterSlot.id,
                    proposalType: 'POSTPONEMENT',
                    reason: params.reason,
                    expiresInMinutes: 180,
                    isForcedEmergency: Boolean(params.isForcedEmergency),
                    proposedByUserId: params.actorUserId ?? null,
                });
                created.push(prop);
                laterSlot.heldVehicles += 1;
                laterSlot.heldQuantityQtl += booking.quantityQuintals;
            }
            catch {
                // Continue to next booking
            }
        }
    }
    return created;
}
