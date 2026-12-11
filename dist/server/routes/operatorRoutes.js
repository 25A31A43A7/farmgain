import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { updateSlotSchema, weighbridgeStageSchema } from '../validators/schemas.js';
import { createProposalWithHold, ensureSlotsForCentreDate, expireStaleProposals, getSlotRemainingCapacity, runEventDrivenPreponementCheck, runPostponementForSlot, } from '../services/slotService.js';
import { processWeighbridgeStage } from '../services/weighbridgeService.js';
import { getTodayDateISO } from '../utils/helpers.js';
import { recordAuditLog } from '../utils/audit.js';
const router = Router();
router.use(requireAuth, requireRole('OPERATOR', 'ADMIN'));
router.get('/centre', async (req, res) => {
    const centreId = req.user.role === 'OPERATOR'
        ? req.user.operatorCentreId
        : String(req.query.centreId || '');
    if (!centreId) {
        res.status(400).json({ error: 'No assigned centre found.' });
        return;
    }
    const centre = await prisma.procurementCentre.findUnique({ where: { id: centreId } });
    if (!centre) {
        res.status(404).json({ error: 'Centre not found.' });
        return;
    }
    const date = String(req.query.date || getTodayDateISO());
    const slots = await ensureSlotsForCentreDate(centre.id, date);
    res.json({
        centre: {
            ...centre,
            acceptedCommodities: JSON.parse(centre.acceptedCommoditiesJson || '[]'),
            remainingDailyQtl: Math.max(0, Math.round((centre.dailyIntakeCapacityQtl - centre.currentIntakeQtl) * 100) / 100),
        },
        date,
        slots: slots.map((s) => ({ ...s, ...getSlotRemainingCapacity(s) })),
    });
});
router.put('/centre-status', async (req, res) => {
    const centreId = req.user.role === 'OPERATOR'
        ? req.user.operatorCentreId
        : String(req.body.centreId || '');
    const { operationalStatus, estimatedQueueMinutes, dailyIntakeCapacityQtl } = req.body;
    const updated = await prisma.procurementCentre.update({
        where: { id: centreId },
        data: {
            ...(operationalStatus ? { operationalStatus } : {}),
            ...(typeof estimatedQueueMinutes === 'number' ? { estimatedQueueMinutes } : {}),
            ...(typeof dailyIntakeCapacityQtl === 'number' ? { dailyIntakeCapacityQtl } : {}),
        },
    });
    await recordAuditLog({
        actorUserId: req.user.id,
        actorRole: req.user.role,
        action: 'OPERATOR_UPDATED_CENTRE_STATUS',
        entityType: 'ProcurementCentre',
        entityId: centreId,
        details: { operationalStatus, estimatedQueueMinutes, dailyIntakeCapacityQtl },
    });
    res.json({ centre: updated });
});
router.get('/bookings', async (req, res) => {
    await expireStaleProposals();
    const centreId = req.user.role === 'OPERATOR'
        ? req.user.operatorCentreId
        : req.query.centreId
            ? String(req.query.centreId)
            : undefined;
    const date = req.query.date ? String(req.query.date) : undefined;
    const bookings = await prisma.booking.findMany({
        where: {
            ...(centreId ? { centreId } : {}),
            ...(date ? { bookingDate: date } : {}),
        },
        include: {
            farmer: {
                include: {
                    user: { select: { fullName: true, mobile: true, preferredLanguage: true } },
                },
            },
            commodity: { include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } } },
            centre: true,
            slot: true,
            weighbridgeRecord: true,
            transaction: true,
            reschedulingProposals: {
                include: { originalSlot: true, proposedSlot: true },
                orderBy: { createdAt: 'desc' },
            },
        },
        orderBy: [{ bookingDate: 'asc' }, { slotWindow: 'asc' }, { createdAt: 'asc' }],
    });
    res.json({ bookings });
});
router.put('/slots/:id', async (req, res) => {
    try {
        const parsed = updateSlotSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid slot update' });
            return;
        }
        const slotId = String(req.params.id);
        const slot = await prisma.slot.findUnique({ where: { id: slotId } });
        if (!slot) {
            res.status(404).json({ error: 'Slot not found.' });
            return;
        }
        if (req.user.role === 'OPERATOR' && slot.centreId !== req.user.operatorCentreId) {
            res.status(403).json({ error: 'Unauthorized: slot belongs to another procurement centre.' });
            return;
        }
        const updated = await prisma.slot.update({
            where: { id: slotId },
            data: {
                ...(parsed.data.status ? { status: parsed.data.status } : {}),
                ...(parsed.data.maxVehicles !== undefined ? { maxVehicles: parsed.data.maxVehicles } : {}),
                ...(parsed.data.maxQuantityQtl !== undefined
                    ? { maxQuantityQtl: parsed.data.maxQuantityQtl }
                    : {}),
                ...(parsed.data.maintenanceNote !== undefined
                    ? { maintenanceNote: parsed.data.maintenanceNote }
                    : {}),
            },
        });
        await recordAuditLog({
            actorUserId: req.user.id,
            actorRole: req.user.role,
            action: 'OPERATOR_UPDATED_SLOT',
            entityType: 'Slot',
            entityId: slotId,
            details: parsed.data,
        });
        // Event-driven triggers on capacity/status changes
        let triggeredProposals = [];
        if (parsed.data.status === 'MAINTENANCE' || parsed.data.status === 'FULL') {
            if (req.body.autoProposeLater) {
                triggeredProposals = await runPostponementForSlot({
                    slotId,
                    reason: parsed.data.maintenanceNote ||
                        `Depot slot marked ${parsed.data.status} due to operational congestion/maintenance`,
                    actorUserId: req.user.id,
                });
            }
        }
        else if (parsed.data.status === 'AVAILABLE' ||
            (parsed.data.maxVehicles && parsed.data.maxVehicles > slot.maxVehicles)) {
            triggeredProposals = await runEventDrivenPreponementCheck({
                centreId: slot.centreId,
                date: slot.date,
                triggerReason: 'Depot operator increased slot capacity',
                actorUserId: req.user.id,
            });
        }
        res.json({
            slot: { ...updated, ...getSlotRemainingCapacity(updated) },
            triggeredProposalsCount: triggeredProposals.length,
        });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update slot.';
        res.status(400).json({ error: msg });
    }
});
router.post('/reschedule', async (req, res) => {
    try {
        const { mode, bookingId, proposedSlotId, slotId, reason, isForcedEmergency } = req.body;
        if (mode === 'POSTPONE_SLOT' && slotId) {
            const slot = await prisma.slot.findUnique({ where: { id: String(slotId) } });
            if (!slot) {
                res.status(404).json({ error: 'Slot not found.' });
                return;
            }
            if (req.user.role === 'OPERATOR' && slot.centreId !== req.user.operatorCentreId) {
                res.status(403).json({ error: 'Unauthorized centre access.' });
                return;
            }
            const proposals = await runPostponementForSlot({
                slotId: slot.id,
                reason: String(reason || 'Depot congestion postponement advisory'),
                actorUserId: req.user.id,
                isForcedEmergency: Boolean(isForcedEmergency),
            });
            res.status(201).json({ createdCount: proposals.length, proposals });
            return;
        }
        if (!bookingId || !proposedSlotId) {
            res.status(400).json({ error: 'bookingId and proposedSlotId are required.' });
            return;
        }
        const booking = await prisma.booking.findUnique({ where: { id: String(bookingId) } });
        if (!booking) {
            res.status(404).json({ error: 'Booking not found.' });
            return;
        }
        if (req.user.role === 'OPERATOR' && booking.centreId !== req.user.operatorCentreId) {
            res.status(403).json({ error: 'Unauthorized centre access.' });
            return;
        }
        const proposal = await createProposalWithHold({
            bookingId: String(bookingId),
            proposedSlotId: String(proposedSlotId),
            proposalType: req.body.proposalType === 'PREPONEMENT' ? 'PREPONEMENT' : 'POSTPONEMENT',
            reason: String(reason || 'Operator proposed slot optimization'),
            expiresInMinutes: Number(req.body.expiresInMinutes || 120),
            isForcedEmergency: Boolean(isForcedEmergency),
            proposedByUserId: req.user.id,
        });
        res.status(201).json({ proposal });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Reschedule operation failed.';
        res.status(400).json({ error: msg });
    }
});
router.post('/weighbridge', async (req, res) => {
    try {
        const parsed = weighbridgeStageSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid weighbridge payload' });
            return;
        }
        let operatorProfileId = req.user.operatorProfileId;
        let operatorCentreId = req.user.operatorCentreId;
        // Allow ADMIN to operate weighbridge in demo/override if needed by finding centre operator
        if (req.user.role === 'ADMIN' && !operatorProfileId) {
            const booking = await prisma.booking.findUnique({ where: { id: parsed.data.bookingId } });
            if (!booking) {
                res.status(404).json({ error: 'Booking not found.' });
                return;
            }
            const op = await prisma.operatorProfile.findFirst({
                where: { centreId: booking.centreId },
            });
            if (!op) {
                res.status(400).json({ error: 'No operator assigned to booking centre.' });
                return;
            }
            operatorProfileId = op.id;
            operatorCentreId = op.centreId;
        }
        const result = await processWeighbridgeStage({
            ...parsed.data,
            operatorProfileId: operatorProfileId,
            operatorCentreId: operatorCentreId,
            actorUserId: req.user.id,
            actorRole: req.user.role,
        });
        res.json(result);
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Weighbridge update failed.';
        res.status(400).json({ error: msg });
    }
});
router.get('/history', async (req, res) => {
    const centreId = req.user.role === 'OPERATOR'
        ? req.user.operatorCentreId
        : req.query.centreId
            ? String(req.query.centreId)
            : undefined;
    const records = await prisma.weighbridgeRecord.findMany({
        where: centreId ? { centreId } : {},
        include: {
            booking: {
                include: {
                    farmer: { include: { user: { select: { fullName: true, mobile: true } } } },
                    commodity: true,
                },
            },
            transaction: true,
            operator: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
    });
    res.json({ records });
});
export default router;
