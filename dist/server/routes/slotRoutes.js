import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createProposalSchema } from '../validators/schemas.js';
import { acceptReschedulingProposal, createProposalWithHold, declineReschedulingProposal, ensureSlotsForCentreDate, expireStaleProposals, getSlotRemainingCapacity, runEventDrivenPreponementCheck, } from '../services/slotService.js';
import { getTodayDateISO } from '../utils/helpers.js';
const router = Router();
router.get('/availability', async (req, res) => {
    try {
        await expireStaleProposals();
        const centreId = String(req.query.centreId || '');
        const date = req.query.date ? String(req.query.date) : getTodayDateISO();
        if (!centreId) {
            res.status(400).json({ error: 'centreId query parameter is required.' });
            return;
        }
        const slots = await ensureSlotsForCentreDate(centreId, date);
        res.json({
            date,
            slots: slots.map((s) => ({ ...s, ...getSlotRemainingCapacity(s) })),
        });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load slot availability.';
        res.status(400).json({ error: msg });
    }
});
router.post('/proposals', requireAuth, requireRole('OPERATOR', 'ADMIN'), async (req, res) => {
    try {
        const parsed = createProposalSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid proposal data' });
            return;
        }
        const booking = await prisma.booking.findUnique({ where: { id: parsed.data.bookingId } });
        if (!booking) {
            res.status(404).json({ error: 'Booking not found.' });
            return;
        }
        if (req.user.role === 'OPERATOR' && booking.centreId !== req.user.operatorCentreId) {
            res.status(403).json({ error: 'Unauthorized: booking belongs to a different centre.' });
            return;
        }
        const proposal = await createProposalWithHold({
            ...parsed.data,
            proposedByUserId: req.user.id,
        });
        res.status(201).json({ proposal });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create proposal.';
        res.status(400).json({ error: msg });
    }
});
router.post('/proposals/:id/accept', requireAuth, requireRole('FARMER', 'ADMIN', 'OPERATOR'), async (req, res) => {
    try {
        const result = await acceptReschedulingProposal({
            proposalId: String(req.params.id),
            actorUserId: req.user.id,
            actorRole: req.user.role,
            farmerProfileId: req.user.farmerProfileId,
        });
        res.json(result);
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to accept proposal.';
        res.status(400).json({ error: msg });
    }
});
router.post('/proposals/:id/decline', requireAuth, requireRole('FARMER', 'ADMIN', 'OPERATOR'), async (req, res) => {
    try {
        const proposal = await declineReschedulingProposal({
            proposalId: String(req.params.id),
            actorUserId: req.user.id,
            actorRole: req.user.role,
            farmerProfileId: req.user.farmerProfileId,
        });
        res.json({ proposal });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to decline proposal.';
        res.status(400).json({ error: msg });
    }
});
router.get('/rescheduling-history', requireAuth, async (req, res) => {
    await expireStaleProposals();
    const whereClause = req.user.role === 'FARMER'
        ? { farmerId: req.user.farmerProfileId }
        : req.user.role === 'OPERATOR'
            ? { centreId: req.user.operatorCentreId }
            : {};
    const proposals = await prisma.reschedulingProposal.findMany({
        where: whereClause,
        include: {
            booking: {
                select: {
                    bookingToken: true,
                    quantityQuintals: true,
                    status: true,
                    commodity: { select: { nameEn: true, nameTe: true, nameHi: true } },
                },
            },
            farmer: { include: { user: { select: { fullName: true, mobile: true } } } },
            centre: { select: { nameEn: true, nameTe: true, nameHi: true } },
            originalSlot: true,
            proposedSlot: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
    });
    res.json({ proposals });
});
router.post('/run-preponement-check', requireAuth, requireRole('OPERATOR', 'ADMIN'), async (req, res) => {
    try {
        const centreId = req.user.role === 'OPERATOR'
            ? req.user.operatorCentreId
            : String(req.body.centreId || '');
        const date = String(req.body.date || getTodayDateISO());
        if (!centreId) {
            res.status(400).json({ error: 'centreId is required.' });
            return;
        }
        const proposals = await runEventDrivenPreponementCheck({
            centreId,
            date,
            triggerReason: String(req.body.reason || 'Operator triggered smart earlier-slot check'),
            actorUserId: req.user.id,
        });
        res.json({ createdCount: proposals.length, proposals });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Preponement check failed.';
        res.status(400).json({ error: msg });
    }
});
export default router;
