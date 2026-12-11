import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { requireAuth, requireRole, sensitiveActionLimiter, } from '../middleware/auth.js';
import { createBookingSchema } from '../validators/schemas.js';
import { cancelBookingTransaction, createBookingTransaction, } from '../services/bookingService.js';
import { createProposalWithHold, ensureSlotsForCentreDate, getSlotRemainingCapacity, } from '../services/slotService.js';
import { parseSlotStartHour } from '../utils/helpers.js';
const router = Router();
router.use(requireAuth);
router.post('/', requireRole('FARMER'), sensitiveActionLimiter, async (req, res) => {
    try {
        const parsed = createBookingSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking input' });
            return;
        }
        const result = await createBookingTransaction({
            farmerProfileId: req.user.farmerProfileId,
            userId: req.user.id,
            ...parsed.data,
        });
        res.status(201).json(result);
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create booking.';
        res.status(400).json({ error: msg });
    }
});
// Protected token verification endpoint for QR scanner & gate verification
router.get('/token/:token', requireRole('OPERATOR', 'ADMIN', 'FARMER'), async (req, res) => {
    const tokenParam = String(req.params.token).trim();
    const booking = await prisma.booking.findFirst({
        where: {
            OR: [{ bookingToken: tokenParam }, { verificationCode: tokenParam }],
        },
        include: {
            centre: true,
            commodity: { include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } } },
            slot: true,
            farmer: {
                include: {
                    user: { select: { fullName: true, mobile: true, preferredLanguage: true } },
                },
            },
            weighbridgeRecord: true,
            transaction: true,
        },
    });
    if (!booking) {
        res.status(404).json({ error: 'Booking token not found or invalid.' });
        return;
    }
    if (req.user.role === 'FARMER' && booking.farmerId !== req.user.farmerProfileId) {
        res.status(403).json({ error: 'Access denied: this gate pass belongs to another farmer.' });
        return;
    }
    if (req.user.role === 'OPERATOR' && booking.centreId !== req.user.operatorCentreId) {
        res.status(403).json({
            error: 'Access denied: booking belongs to a different procurement centre.',
        });
        return;
    }
    res.json({ booking });
});
router.get('/:id', async (req, res) => {
    const booking = await prisma.booking.findUnique({
        where: { id: String(req.params.id) },
        include: {
            centre: true,
            commodity: { include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } } },
            slot: true,
            farmer: {
                include: {
                    user: { select: { fullName: true, mobile: true, preferredLanguage: true } },
                },
            },
            weighbridgeRecord: true,
            transaction: true,
            reschedulingProposals: {
                include: { originalSlot: true, proposedSlot: true },
                orderBy: { createdAt: 'desc' },
            },
        },
    });
    if (!booking) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
    }
    if (req.user.role === 'FARMER' && booking.farmerId !== req.user.farmerProfileId) {
        res.status(403).json({ error: 'Unauthorized to view this booking.' });
        return;
    }
    if (req.user.role === 'OPERATOR' && booking.centreId !== req.user.operatorCentreId) {
        res.status(403).json({ error: 'Unauthorized: booking belongs to another centre.' });
        return;
    }
    res.json({ booking });
});
router.put('/:id/cancel', requireRole('FARMER', 'ADMIN', 'OPERATOR'), async (req, res) => {
    try {
        const result = await cancelBookingTransaction({
            bookingId: String(req.params.id),
            actorUserId: req.user.id,
            actorRole: req.user.role,
            farmerProfileId: req.user.farmerProfileId,
        });
        res.json(result);
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to cancel booking.';
        res.status(400).json({ error: msg });
    }
});
// Farmer manual rescheduling request to a chosen slot at the same centre
router.post('/:id/request-reschedule', requireRole('FARMER'), async (req, res) => {
    try {
        const targetSlotId = String(req.body.targetSlotId || '');
        const reason = String(req.body.reason || 'Farmer requested manual slot change');
        if (!targetSlotId) {
            res.status(400).json({ error: 'targetSlotId is required.' });
            return;
        }
        const booking = await prisma.booking.findUnique({
            where: { id: String(req.params.id) },
            include: { slot: true },
        });
        if (!booking || booking.farmerId !== req.user.farmerProfileId) {
            res.status(404).json({ error: 'Booking not found.' });
            return;
        }
        await ensureSlotsForCentreDate(booking.centreId, booking.bookingDate);
        const targetSlot = await prisma.slot.findUnique({ where: { id: targetSlotId } });
        if (!targetSlot || targetSlot.centreId !== booking.centreId) {
            res.status(400).json({ error: 'Target slot is invalid.' });
            return;
        }
        const rem = getSlotRemainingCapacity(targetSlot);
        if (!rem.isAvailable || rem.remainingQuantityQtl < booking.quantityQuintals) {
            res.status(400).json({ error: 'Target slot does not have sufficient capacity.' });
            return;
        }
        const isEarlier = targetSlot.date < booking.bookingDate ||
            (targetSlot.date === booking.bookingDate &&
                parseSlotStartHour(targetSlot.windowStart) < parseSlotStartHour(booking.slot.windowStart));
        const proposal = await createProposalWithHold({
            bookingId: booking.id,
            proposedSlotId: targetSlot.id,
            proposalType: isEarlier ? 'PREPONEMENT' : 'POSTPONEMENT',
            reason,
            expiresInMinutes: 60,
            proposedByUserId: req.user.id,
        });
        res.status(201).json({ proposal });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Manual rescheduling request failed.';
        res.status(400).json({ error: msg });
    }
});
export default router;
