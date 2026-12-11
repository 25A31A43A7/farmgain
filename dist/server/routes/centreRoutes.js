import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { discoverCentres, ensureSlotsForCentreDate, expireStaleProposals, getSlotRemainingCapacity, } from '../services/slotService.js';
import { getTodayDateISO } from '../utils/helpers.js';
const router = Router();
router.get('/commodities', async (_req, res) => {
    const commodities = await prisma.commodity.findMany({
        where: { isActive: true },
        include: {
            mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 },
        },
        orderBy: { nameEn: 'asc' },
    });
    res.json({
        commodities: commodities.map((c) => ({
            ...c,
            currentMsp: c.mspRecords[0] ?? null,
        })),
    });
});
router.get('/', async (req, res) => {
    try {
        const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
        const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
        const commodityCode = req.query.commodityCode ? String(req.query.commodityCode) : undefined;
        const date = req.query.date ? String(req.query.date) : getTodayDateISO();
        const search = req.query.search ? String(req.query.search) : undefined;
        const centreType = req.query.centreType ? String(req.query.centreType) : undefined;
        const centres = await discoverCentres({
            lat: Number.isFinite(lat) ? lat : undefined,
            lng: Number.isFinite(lng) ? lng : undefined,
            commodityCode,
            date,
            search,
            centreType,
            onlyVerified: true,
        });
        res.json({ centres, date });
    }
    catch (err) {
        console.error('[GetCentres]', err);
        res.status(500).json({ error: 'Failed to discover procurement centres.' });
    }
});
router.get('/:id', async (req, res) => {
    const centre = await prisma.procurementCentre.findUnique({
        where: { id: String(req.params.id) },
    });
    if (!centre) {
        res.status(404).json({ error: 'Procurement centre not found.' });
        return;
    }
    res.json({
        centre: {
            ...centre,
            acceptedCommodities: JSON.parse(centre.acceptedCommoditiesJson || '[]'),
        },
    });
});
router.get('/:id/availability', async (req, res) => {
    try {
        await expireStaleProposals();
        const centreId = String(req.params.id);
        const date = req.query.date ? String(req.query.date) : getTodayDateISO();
        const centre = await prisma.procurementCentre.findUnique({ where: { id: centreId } });
        if (!centre) {
            res.status(404).json({ error: 'Procurement centre not found.' });
            return;
        }
        const slots = await ensureSlotsForCentreDate(centreId, date);
        const enrichedSlots = slots.map((s) => ({
            ...s,
            ...getSlotRemainingCapacity(s),
        }));
        const alternatives = await discoverCentres({
            lat: centre.latitude,
            lng: centre.longitude,
            date,
            onlyVerified: true,
        });
        res.json({
            centre: {
                ...centre,
                acceptedCommodities: JSON.parse(centre.acceptedCommoditiesJson || '[]'),
                remainingDailyQtl: Math.max(0, Math.round((centre.dailyIntakeCapacityQtl - centre.currentIntakeQtl) * 100) / 100),
            },
            date,
            slots: enrichedSlots,
            alternatives: alternatives.filter((a) => a.id !== centre.id && a.operationalStatus === 'OPEN').slice(0, 3),
        });
    }
    catch (err) {
        console.error('[CentreAvailability]', err);
        res.status(500).json({ error: 'Failed to fetch centre slot availability.' });
    }
});
export default router;
