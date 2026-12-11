import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createCommoditySchema } from '../validators/schemas.js';
import { recordAuditLog } from '../utils/audit.js';
const router = Router();
router.use(requireAuth, requireRole('ADMIN'));
router.get('/dashboard', async (req, res) => {
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
    const dateTo = req.query.dateTo ? String(req.query.dateTo) : undefined;
    const centreId = req.query.centreId ? String(req.query.centreId) : undefined;
    const commodityId = req.query.commodityId ? String(req.query.commodityId) : undefined;
    const bookingWhere = {
        ...(centreId ? { centreId } : {}),
        ...(commodityId ? { commodityId } : {}),
        ...(dateFrom || dateTo
            ? {
                bookingDate: {
                    ...(dateFrom ? { gte: dateFrom } : {}),
                    ...(dateTo ? { lte: dateTo } : {}),
                },
            }
            : {}),
    };
    const [totalFarmers, verifiedCentres, centres, bookings, transactions, slots, notifications,] = await Promise.all([
        prisma.farmerProfile.count(),
        prisma.procurementCentre.count({ where: { verificationStatus: 'VERIFIED' } }),
        prisma.procurementCentre.findMany({ orderBy: { nameEn: 'asc' } }),
        prisma.booking.findMany({
            where: bookingWhere,
            include: { centre: true, commodity: true },
        }),
        prisma.procurementTransaction.findMany({
            where: {
                ...(centreId ? { centreId } : {}),
                ...(commodityId ? { commodityId } : {}),
            },
            include: { centre: true, commodity: true },
        }),
        prisma.slot.findMany({
            where: {
                ...(centreId ? { centreId } : {}),
                ...(dateFrom || dateTo
                    ? {
                        date: {
                            ...(dateFrom ? { gte: dateFrom } : {}),
                            ...(dateTo ? { lte: dateTo } : {}),
                        },
                    }
                    : {}),
            },
        }),
        prisma.notification.findMany(),
    ]);
    const activeBookings = bookings.filter((b) => ['PENDING', 'CONFIRMED', 'RESCHEDULED', 'ARRIVED', 'PROCESSING'].includes(b.status)).length;
    const completedProcurements = transactions.length;
    const totalProcuredQtyQtl = Math.round(transactions.reduce((acc, t) => acc + t.netQuantityQuintals, 0) * 100) / 100;
    const estimatedProcurementValueInr = Math.round(transactions.reduce((acc, t) => acc + t.finalPayableInr, 0) * 100) / 100;
    const totalSlotCap = slots.reduce((acc, s) => acc + s.maxVehicles, 0);
    const totalSlotBooked = slots.reduce((acc, s) => acc + s.bookedVehicles, 0);
    const slotUtilizationPct = totalSlotCap > 0 ? Math.round((totalSlotBooked / totalSlotCap) * 1000) / 10 : 0;
    // Centre-wise aggregation
    const centreWiseMap = new Map();
    for (const c of centres) {
        centreWiseMap.set(c.id, {
            centreId: c.id,
            nameEn: c.nameEn,
            district: c.district,
            bookings: 0,
            procuredQtl: 0,
            valueInr: 0,
            operationalStatus: c.operationalStatus,
            utilizationPct: c.dailyIntakeCapacityQtl > 0
                ? Math.round((c.currentIntakeQtl / c.dailyIntakeCapacityQtl) * 1000) / 10
                : 0,
        });
    }
    for (const b of bookings) {
        const entry = centreWiseMap.get(b.centreId);
        if (entry)
            entry.bookings += 1;
    }
    for (const t of transactions) {
        const entry = centreWiseMap.get(t.centreId);
        if (entry) {
            entry.procuredQtl = Math.round((entry.procuredQtl + t.netQuantityQuintals) * 100) / 100;
            entry.valueInr = Math.round((entry.valueInr + t.finalPayableInr) * 100) / 100;
        }
    }
    // Commodity-wise aggregation
    const commodityMap = new Map();
    for (const b of bookings) {
        const cur = commodityMap.get(b.commodityId) ?? {
            commodityId: b.commodityId,
            nameEn: b.commodity.nameEn,
            bookings: 0,
            declaredQtl: 0,
            procuredQtl: 0,
            valueInr: 0,
        };
        cur.bookings += 1;
        cur.declaredQtl = Math.round((cur.declaredQtl + b.quantityQuintals) * 100) / 100;
        commodityMap.set(b.commodityId, cur);
    }
    for (const t of transactions) {
        const cur = commodityMap.get(t.commodityId) ?? {
            commodityId: t.commodityId,
            nameEn: t.commodity.nameEn,
            bookings: 0,
            declaredQtl: 0,
            procuredQtl: 0,
            valueInr: 0,
        };
        cur.procuredQtl = Math.round((cur.procuredQtl + t.netQuantityQuintals) * 100) / 100;
        cur.valueInr = Math.round((cur.valueInr + t.finalPayableInr) * 100) / 100;
        commodityMap.set(t.commodityId, cur);
    }
    // Daily activity series
    const dailyMap = new Map();
    for (const b of bookings) {
        const cur = dailyMap.get(b.bookingDate) ?? { date: b.bookingDate, bookings: 0, quantityQtl: 0 };
        cur.bookings += 1;
        cur.quantityQtl = Math.round((cur.quantityQtl + b.quantityQuintals) * 100) / 100;
        dailyMap.set(b.bookingDate, cur);
    }
    const notificationStats = {
        total: notifications.length,
        pending: notifications.filter((n) => n.deliveryStatus === 'PENDING').length,
        sent: notifications.filter((n) => n.deliveryStatus === 'SENT').length,
        delivered: notifications.filter((n) => n.deliveryStatus === 'DELIVERED').length,
        failed: notifications.filter((n) => n.deliveryStatus === 'FAILED').length,
        simulated: notifications.filter((n) => n.deliveryStatus === 'SIMULATED').length,
    };
    res.json({
        isDemonstrationData: true,
        kpis: {
            totalFarmers,
            verifiedCentres,
            activeBookings,
            completedProcurements,
            totalProcuredQtyQtl,
            estimatedProcurementValueInr,
            slotUtilizationPct,
        },
        centreWise: Array.from(centreWiseMap.values()),
        commodityWise: Array.from(commodityMap.values()),
        dailyActivity: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
        notificationStats,
        congestionSummary: centres.map((c) => ({
            id: c.id,
            nameEn: c.nameEn,
            district: c.district,
            operationalStatus: c.operationalStatus,
            estimatedQueueMinutes: c.estimatedQueueMinutes,
            currentIntakeQtl: c.currentIntakeQtl,
            dailyIntakeCapacityQtl: c.dailyIntakeCapacityQtl,
        })),
    });
});
router.get('/farmers', async (_req, res) => {
    const farmers = await prisma.farmerProfile.findMany({
        include: {
            user: {
                select: {
                    id: true,
                    fullName: true,
                    mobile: true,
                    preferredLanguage: true,
                    isDemoAccount: true,
                    createdAt: true,
                },
            },
            _count: { select: { bookings: true } },
        },
        orderBy: { createdAt: 'desc' },
    });
    res.json({ farmers });
});
router.get('/centres', async (_req, res) => {
    const centres = await prisma.procurementCentre.findMany({
        include: {
            _count: { select: { bookings: true, operators: true } },
        },
        orderBy: { createdAt: 'desc' },
    });
    res.json({
        centres: centres.map((c) => ({
            ...c,
            acceptedCommodities: JSON.parse(c.acceptedCommoditiesJson || '[]'),
        })),
    });
});
router.post('/centres', async (req, res) => {
    try {
        const b = req.body;
        const created = await prisma.procurementCentre.create({
            data: {
                code: String(b.code || `CTR-${Date.now().toString().slice(-4)}`),
                nameEn: String(b.nameEn),
                nameTe: String(b.nameTe || b.nameEn),
                nameHi: String(b.nameHi || b.nameEn),
                centreType: String(b.centreType || 'APMC'),
                latitude: Number(b.latitude),
                longitude: Number(b.longitude),
                address: String(b.address),
                district: String(b.district),
                state: String(b.state || 'Andhra Pradesh'),
                contactNumber: String(b.contactNumber || '9800000000'),
                verificationStatus: String(b.verificationStatus || 'PENDING'),
                operationalStatus: String(b.operationalStatus || 'OPEN'),
                dailyIntakeCapacityQtl: Number(b.dailyIntakeCapacityQtl || 1000),
                weighbridgeBays: Number(b.weighbridgeBays || 4),
                openHour: Number(b.openHour || 8),
                closeHour: Number(b.closeHour || 18),
                maxVehiclesPerSlot: Number(b.maxVehiclesPerSlot || 8),
                maxQtyPerSlotQtl: Number(b.maxQtyPerSlotQtl || 300),
                acceptedCommoditiesJson: JSON.stringify(Array.isArray(b.acceptedCommodities) ? b.acceptedCommodities : ['PADDY_A', 'PADDY_C']),
                isDemoData: true,
            },
        });
        res.status(201).json({ centre: created });
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create centre' });
    }
});
router.put('/centres/:id/verification', async (req, res) => {
    const id = String(req.params.id);
    const { verificationStatus, operationalStatus, dailyIntakeCapacityQtl, maxVehiclesPerSlot } = req.body;
    const updated = await prisma.procurementCentre.update({
        where: { id },
        data: {
            ...(verificationStatus ? { verificationStatus } : {}),
            ...(operationalStatus ? { operationalStatus } : {}),
            ...(typeof dailyIntakeCapacityQtl === 'number' ? { dailyIntakeCapacityQtl } : {}),
            ...(typeof maxVehiclesPerSlot === 'number' ? { maxVehiclesPerSlot } : {}),
        },
    });
    await recordAuditLog({
        actorUserId: req.user.id,
        actorRole: 'ADMIN',
        action: 'ADMIN_UPDATED_CENTRE',
        entityType: 'ProcurementCentre',
        entityId: id,
        details: { verificationStatus, operationalStatus, dailyIntakeCapacityQtl },
    });
    res.json({ centre: updated });
});
router.get('/commodities', async (_req, res) => {
    const commodities = await prisma.commodity.findMany({
        include: { mspRecords: { orderBy: { effectiveDate: 'desc' } } },
        orderBy: { nameEn: 'asc' },
    });
    res.json({ commodities });
});
router.post('/commodities', async (req, res) => {
    const parsed = createCommoditySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid commodity data' });
        return;
    }
    const d = parsed.data;
    const now = new Date();
    const created = await prisma.commodity.create({
        data: {
            code: d.code.toUpperCase(),
            nameEn: d.nameEn,
            nameTe: d.nameTe,
            nameHi: d.nameHi,
            bagWeightKg: d.bagWeightKg,
            maundWeightKg: d.maundWeightKg,
            maxMoisturePct: d.maxMoisturePct,
            qualityRequirements: d.qualityRequirements,
            activeSeason: d.activeSeason,
            effectiveDate: now,
            dataSource: d.dataSource,
            verificationStatus: 'DEMO_SAMPLE',
            mspRecords: {
                create: {
                    mspPerQuintal: d.mspPerQuintal,
                    season: d.activeSeason,
                    effectiveDate: now,
                    dataSource: d.dataSource,
                    isDemoSample: true,
                    verificationStatus: 'DEMO_SAMPLE',
                },
            },
        },
        include: { mspRecords: true },
    });
    await recordAuditLog({
        actorUserId: req.user.id,
        actorRole: 'ADMIN',
        action: 'ADMIN_CREATED_COMMODITY',
        entityType: 'Commodity',
        entityId: created.id,
        details: { code: created.code, mspPerQuintal: d.mspPerQuintal },
    });
    res.status(201).json({ commodity: created });
});
router.put('/commodities/:id/msp', async (req, res) => {
    const id = String(req.params.id);
    const mspPerQuintal = Number(req.body.mspPerQuintal);
    if (!Number.isFinite(mspPerQuintal) || mspPerQuintal <= 0) {
        res.status(400).json({ error: 'Valid mspPerQuintal is required.' });
        return;
    }
    const commodity = await prisma.commodity.findUnique({ where: { id } });
    if (!commodity) {
        res.status(404).json({ error: 'Commodity not found.' });
        return;
    }
    const record = await prisma.mSPRecord.create({
        data: {
            commodityId: id,
            mspPerQuintal,
            season: String(req.body.season || commodity.activeSeason),
            effectiveDate: new Date(),
            dataSource: String(req.body.dataSource || 'Admin Demo Update'),
            isDemoSample: true,
            verificationStatus: 'DEMO_SAMPLE',
        },
    });
    res.status(201).json({ mspRecord: record });
});
router.get('/operators', async (_req, res) => {
    const [operators, auditLogs] = await Promise.all([
        prisma.operatorProfile.findMany({
            include: {
                user: { select: { fullName: true, mobile: true, isDemoAccount: true } },
                centre: { select: { nameEn: true, district: true } },
                _count: { select: { weighbridgeChecks: true } },
            },
        }),
        prisma.auditLog.findMany({
            orderBy: { createdAt: 'desc' },
            take: 60,
            include: { actor: { select: { fullName: true, role: true } } },
        }),
    ]);
    res.json({ operators, auditLogs });
});
router.get('/reports', async (_req, res) => {
    const [bookings, transactions, proposals] = await Promise.all([
        prisma.booking.findMany({
            include: {
                centre: { select: { nameEn: true, district: true, centreType: true } },
                commodity: { select: { nameEn: true } },
                farmer: { include: { user: { select: { fullName: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
        }),
        prisma.procurementTransaction.findMany({
            include: {
                centre: { select: { nameEn: true, district: true } },
                commodity: { select: { nameEn: true } },
                farmer: { include: { user: { select: { fullName: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
        }),
        prisma.reschedulingProposal.findMany({
            include: {
                booking: { select: { bookingToken: true } },
                originalSlot: { select: { label: true } },
                proposedSlot: { select: { label: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        }),
    ]);
    res.json({
        platform: 'FarmGain',
        generatedAt: new Date().toISOString(),
        isDemonstrationData: true,
        bookings,
        transactions,
        proposals,
    });
});
router.get('/config', async (_req, res) => {
    const configs = await prisma.systemConfig.findMany({ orderBy: { key: 'asc' } });
    res.json({ configs });
});
router.put('/config', async (req, res) => {
    const { key, value, description } = req.body;
    if (!key || value === undefined) {
        res.status(400).json({ error: 'key and value are required.' });
        return;
    }
    const updated = await prisma.systemConfig.upsert({
        where: { key: String(key) },
        create: {
            key: String(key),
            value: String(value),
            description: String(description || ''),
        },
        update: {
            value: String(value),
            ...(description ? { description: String(description) } : {}),
        },
    });
    res.json({ config: updated });
});
export default router;
