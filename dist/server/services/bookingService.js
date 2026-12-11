import { prisma } from '../utils/prisma.js';
import { convertToQuintals, generateBookingToken, generateVerificationCode, getTodayDateISO, } from '../utils/helpers.js';
import { buildBookingConfirmedMessages, buildSimpleEventMessages, createAndDispatchNotification, } from './notificationService.js';
import { expireStaleProposals, getSlotRemainingCapacity, runEventDrivenPreponementCheck, } from './slotService.js';
import { recordAuditLog } from '../utils/audit.js';
export async function createBookingTransaction(params) {
    await expireStaleProposals();
    const commodity = await prisma.commodity.findUnique({
        where: { id: params.commodityId },
        include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } },
    });
    if (!commodity || !commodity.isActive) {
        throw new Error('Selected commodity is not active.');
    }
    const latestMsp = commodity.mspRecords[0];
    if (!latestMsp) {
        throw new Error('No MSP configuration found for the selected commodity.');
    }
    const quantityQuintals = convertToQuintals(params.enteredQty, params.enteredUnit, params.bagWeightKg ?? commodity.bagWeightKg, params.maundWeightKg ?? commodity.maundWeightKg);
    if (quantityQuintals <= 0) {
        throw new Error('Converted crop quantity must be greater than zero.');
    }
    const estimatedPayoutInr = Math.round(quantityQuintals * latestMsp.mspPerQuintal * 100) / 100;
    const booking = await prisma.$transaction(async (tx) => {
        const centre = await tx.procurementCentre.findUnique({ where: { id: params.centreId } });
        if (!centre)
            throw new Error('Procurement centre not found.');
        if (centre.verificationStatus !== 'VERIFIED') {
            throw new Error('Bookings are only allowed at verified procurement centres.');
        }
        if (centre.operationalStatus === 'MAINTENANCE' || centre.operationalStatus === 'CLOSED') {
            throw new Error(`Centre is currently ${centre.operationalStatus}. Please choose an alternative centre.`);
        }
        const accepted = JSON.parse(centre.acceptedCommoditiesJson || '[]');
        if (accepted.length > 0 && !accepted.includes(commodity.code)) {
            throw new Error(`${commodity.nameEn} is not accepted at ${centre.nameEn}.`);
        }
        const slot = await tx.slot.findUnique({ where: { id: params.slotId } });
        if (!slot || slot.centreId !== centre.id) {
            throw new Error('Selected slot does not belong to the selected centre.');
        }
        if (slot.date < getTodayDateISO()) {
            throw new Error('Cannot book a slot for a past date.');
        }
        if (slot.status !== 'AVAILABLE') {
            throw new Error(`Selected time slot is ${slot.status}.`);
        }
        const rem = getSlotRemainingCapacity(slot);
        if (rem.remainingVehicles < 1) {
            throw new Error('No vehicle capacity remaining in this time window.');
        }
        if (rem.remainingQuantityQtl < quantityQuintals) {
            throw new Error(`Slot quantity capacity exceeded. Remaining in this slot: ${rem.remainingQuantityQtl} Qtl.`);
        }
        if (centre.currentIntakeQtl + quantityQuintals > centre.dailyIntakeCapacityQtl) {
            const remDaily = Math.max(0, Math.round((centre.dailyIntakeCapacityQtl - centre.currentIntakeQtl) * 100) / 100);
            throw new Error(`Centre daily intake capacity exceeded. Remaining daily intake: ${remDaily} Qtl.`);
        }
        // Prevent duplicate active booking for same farmer, slot, and commodity
        const duplicate = await tx.booking.findFirst({
            where: {
                farmerId: params.farmerProfileId,
                slotId: slot.id,
                commodityId: commodity.id,
                status: { in: ['PENDING', 'CONFIRMED', 'RESCHEDULED', 'ARRIVED', 'PROCESSING'] },
            },
        });
        if (duplicate) {
            throw new Error('You already have an active booking for this crop in the selected slot.');
        }
        const newBookedVehicles = slot.bookedVehicles + 1;
        const newBookedQty = Math.round((slot.bookedQuantityQtl + quantityQuintals) * 100) / 100;
        const slotExhausted = newBookedVehicles >= slot.maxVehicles || newBookedQty >= slot.maxQuantityQtl;
        await tx.slot.update({
            where: { id: slot.id },
            data: {
                bookedVehicles: newBookedVehicles,
                bookedQuantityQtl: newBookedQty,
                status: slotExhausted ? 'FULL' : 'AVAILABLE',
            },
        });
        await tx.procurementCentre.update({
            where: { id: centre.id },
            data: {
                currentIntakeQtl: Math.round((centre.currentIntakeQtl + quantityQuintals) * 100) / 100,
            },
        });
        const assignedBay = (slot.bookedVehicles % Math.max(1, centre.weighbridgeBays)) + 1;
        return tx.booking.create({
            data: {
                bookingToken: generateBookingToken(),
                verificationCode: generateVerificationCode(),
                farmerId: params.farmerProfileId,
                centreId: centre.id,
                slotId: slot.id,
                commodityId: commodity.id,
                enteredQty: params.enteredQty,
                enteredUnit: params.enteredUnit,
                quantityQuintals,
                estimatedPayoutInr,
                bookingDate: slot.date,
                slotWindow: slot.label,
                assignedBay,
                status: 'CONFIRMED',
                procurementStatus: 'NOT_STARTED',
                arrivalNotes: params.arrivalNotes ?? null,
                smsConsent: params.smsConsent,
            },
            include: {
                centre: true,
                commodity: true,
                slot: true,
                farmer: { include: { user: true, preference: true } },
            },
        });
    });
    await recordAuditLog({
        actorUserId: params.userId,
        actorRole: 'FARMER',
        action: 'BOOKING_CREATED',
        entityType: 'Booking',
        entityId: booking.id,
        details: {
            bookingToken: booking.bookingToken,
            centreId: booking.centreId,
            slotId: booking.slotId,
            quantityQuintals: booking.quantityQuintals,
        },
    });
    // Step 5-7: Trigger SMS & save notification history safely (never fail booking if SMS fails)
    let notification = null;
    try {
        const user = booking.farmer.user;
        const smsEnabled = booking.smsConsent && (booking.farmer.preference?.smsNotificationsEnabled ?? true);
        notification = await createAndDispatchNotification({
            farmerId: booking.farmerId,
            bookingId: booking.id,
            eventType: 'BOOKING_CONFIRMED',
            preferredLanguage: user.preferredLanguage,
            mobile: user.mobile,
            sendSms: smsEnabled,
            dedupKey: `booking-confirmed-${booking.id}`,
            content: buildBookingConfirmedMessages({
                farmerName: user.fullName,
                token: booking.bookingToken,
                centreNameEn: booking.centre.nameEn,
                centreNameTe: booking.centre.nameTe,
                centreNameHi: booking.centre.nameHi,
                cropEn: booking.commodity.nameEn,
                cropTe: booking.commodity.nameTe,
                cropHi: booking.commodity.nameHi,
                qtyQtl: booking.quantityQuintals,
                date: booking.bookingDate,
                window: booking.slotWindow,
                bay: booking.assignedBay,
                estimatedPayoutInr: booking.estimatedPayoutInr,
            }),
        });
    }
    catch (err) {
        console.error('[BookingService] Notification error (booking kept intact):', err);
    }
    return { booking, notification };
}
export async function cancelBookingTransaction(params) {
    const cancelled = await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.findUnique({
            where: { id: params.bookingId },
            include: {
                slot: true,
                centre: true,
                farmer: { include: { user: true } },
            },
        });
        if (!booking)
            throw new Error('Booking not found.');
        if (params.actorRole === 'FARMER' &&
            params.farmerProfileId &&
            booking.farmerId !== params.farmerProfileId) {
            throw new Error('Unauthorized: cannot cancel another farmer’s booking.');
        }
        if (!['PENDING', 'CONFIRMED', 'RESCHEDULED'].includes(booking.status)) {
            throw new Error(`Booking in status ${booking.status} cannot be cancelled.`);
        }
        // Expire any pending rescheduling proposals for this booking and release their holds
        const pendingProposals = await tx.reschedulingProposal.findMany({
            where: { bookingId: booking.id, status: 'PENDING' },
            include: { proposedSlot: true },
        });
        for (const prop of pendingProposals) {
            await tx.reschedulingProposal.update({
                where: { id: prop.id },
                data: { status: 'EXPIRED', respondedAt: new Date() },
            });
            await tx.slot.update({
                where: { id: prop.proposedSlotId },
                data: {
                    heldVehicles: Math.max(0, prop.proposedSlot.heldVehicles - prop.holdVehicles),
                    heldQuantityQtl: Math.max(0, Math.round((prop.proposedSlot.heldQuantityQtl - prop.holdQuantityQtl) * 100) / 100),
                },
            });
        }
        // Release booked slot capacity
        const newBookedVehicles = Math.max(0, booking.slot.bookedVehicles - 1);
        const newBookedQty = Math.max(0, Math.round((booking.slot.bookedQuantityQtl - booking.quantityQuintals) * 100) / 100);
        await tx.slot.update({
            where: { id: booking.slotId },
            data: {
                bookedVehicles: newBookedVehicles,
                bookedQuantityQtl: newBookedQty,
                status: booking.slot.status === 'FULL' && newBookedVehicles < booking.slot.maxVehicles
                    ? 'AVAILABLE'
                    : booking.slot.status,
            },
        });
        await tx.procurementCentre.update({
            where: { id: booking.centreId },
            data: {
                currentIntakeQtl: Math.max(0, Math.round((booking.centre.currentIntakeQtl - booking.quantityQuintals) * 100) / 100),
            },
        });
        return tx.booking.update({
            where: { id: booking.id },
            data: { status: 'CANCELLED' },
            include: { centre: true, slot: true, farmer: { include: { user: true } } },
        });
    });
    await recordAuditLog({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: 'BOOKING_CANCELLED',
        entityType: 'Booking',
        entityId: cancelled.id,
        details: { bookingToken: cancelled.bookingToken },
    });
    const user = cancelled.farmer.user;
    await createAndDispatchNotification({
        farmerId: cancelled.farmerId,
        bookingId: cancelled.id,
        eventType: 'BOOKING_CANCELLED',
        preferredLanguage: user.preferredLanguage,
        mobile: user.mobile,
        sendSms: cancelled.smsConsent,
        dedupKey: `booking-cancelled-${cancelled.id}`,
        content: buildSimpleEventMessages({
            eventType: 'BOOKING_CANCELLED',
            token: cancelled.bookingToken,
            detailEn: `Your booking at ${cancelled.centre.nameEn} for ${cancelled.bookingDate} (${cancelled.slotWindow}) has been cancelled.`,
            detailTe: `${cancelled.centre.nameTe} వద్ద ${cancelled.bookingDate} (${cancelled.slotWindow}) కోసం మీ బుకింగ్ రద్దు చేయబడింది.`,
            detailHi: `${cancelled.centre.nameHi} पर ${cancelled.bookingDate} (${cancelled.slotWindow}) की आपकी बुकिंग रद्द कर दी गई है।`,
        }),
    });
    // Trigger event-driven preponement check because capacity was freed!
    const preponementProposals = await runEventDrivenPreponementCheck({
        centreId: cancelled.centreId,
        date: cancelled.bookingDate,
        triggerReason: `Earlier slot opened after cancellation of ${cancelled.bookingToken}`,
        actorUserId: params.actorUserId,
    });
    return { cancelled, preponementProposals };
}
