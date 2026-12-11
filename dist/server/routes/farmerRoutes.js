import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { updateFarmerProfileSchema } from '../validators/schemas.js';
import { expireStaleProposals } from '../services/slotService.js';
const router = Router();
router.use(requireAuth, requireRole('FARMER'));
router.get('/profile', async (req, res) => {
    const farmer = await prisma.farmerProfile.findUnique({
        where: { id: req.user.farmerProfileId },
        include: {
            user: {
                select: {
                    id: true,
                    fullName: true,
                    mobile: true,
                    role: true,
                    preferredLanguage: true,
                    isDemoAccount: true,
                },
            },
            preference: true,
        },
    });
    if (!farmer) {
        res.status(404).json({ error: 'Farmer profile not found.' });
        return;
    }
    res.json({ profile: farmer });
});
router.put('/profile', async (req, res) => {
    try {
        const parsed = updateFarmerProfileSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
            return;
        }
        const d = parsed.data;
        const updated = await prisma.$transaction(async (tx) => {
            if (d.fullName || d.preferredLanguage) {
                await tx.user.update({
                    where: { id: req.user.id },
                    data: {
                        ...(d.fullName ? { fullName: d.fullName } : {}),
                        ...(d.preferredLanguage ? { preferredLanguage: d.preferredLanguage } : {}),
                    },
                });
            }
            const profile = await tx.farmerProfile.update({
                where: { id: req.user.farmerProfileId },
                data: {
                    ...(d.village ? { village: d.village } : {}),
                    ...(d.mandal ? { mandal: d.mandal } : {}),
                    ...(d.district ? { district: d.district } : {}),
                    ...(d.state ? { state: d.state } : {}),
                    ...(d.landholdingAcres !== undefined ? { landholdingAcres: d.landholdingAcres } : {}),
                    ...(d.vehicleType ? { vehicleType: d.vehicleType } : {}),
                    ...(d.vehicleNumber !== undefined ? { vehicleNumber: d.vehicleNumber } : {}),
                    ...(d.latitude !== undefined ? { latitude: d.latitude } : {}),
                    ...(d.longitude !== undefined ? { longitude: d.longitude } : {}),
                },
            });
            if (d.preferences) {
                await tx.farmerPreference.upsert({
                    where: { farmerId: profile.id },
                    create: {
                        farmerId: profile.id,
                        autoRescheduleEnabled: d.preferences.autoRescheduleEnabled ?? false,
                        allowPreponement: d.preferences.allowPreponement ?? true,
                        allowPostponement: d.preferences.allowPostponement ?? false,
                        maxShiftHours: d.preferences.maxShiftHours ?? 4,
                        smsNotificationsEnabled: d.preferences.smsNotificationsEnabled ?? true,
                        preferredBagWeightKg: d.preferences.preferredBagWeightKg ?? 50,
                    },
                    update: {
                        ...(d.preferences.autoRescheduleEnabled !== undefined
                            ? { autoRescheduleEnabled: d.preferences.autoRescheduleEnabled }
                            : {}),
                        ...(d.preferences.allowPreponement !== undefined
                            ? { allowPreponement: d.preferences.allowPreponement }
                            : {}),
                        ...(d.preferences.allowPostponement !== undefined
                            ? { allowPostponement: d.preferences.allowPostponement }
                            : {}),
                        ...(d.preferences.maxShiftHours !== undefined
                            ? { maxShiftHours: d.preferences.maxShiftHours }
                            : {}),
                        ...(d.preferences.smsNotificationsEnabled !== undefined
                            ? { smsNotificationsEnabled: d.preferences.smsNotificationsEnabled }
                            : {}),
                        ...(d.preferences.preferredBagWeightKg !== undefined
                            ? { preferredBagWeightKg: d.preferences.preferredBagWeightKg }
                            : {}),
                    },
                });
            }
            return tx.farmerProfile.findUnique({
                where: { id: profile.id },
                include: {
                    user: {
                        select: {
                            id: true,
                            fullName: true,
                            mobile: true,
                            role: true,
                            preferredLanguage: true,
                            isDemoAccount: true,
                        },
                    },
                    preference: true,
                },
            });
        });
        res.json({ profile: updated });
    }
    catch (err) {
        console.error('[UpdateFarmerProfile]', err);
        res.status(500).json({ error: 'Failed to update farmer profile.' });
    }
});
router.get('/bookings', async (req, res) => {
    await expireStaleProposals();
    const bookings = await prisma.booking.findMany({
        where: { farmerId: req.user.farmerProfileId },
        include: {
            centre: true,
            commodity: { include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } } },
            slot: true,
            weighbridgeRecord: true,
            transaction: true,
            reschedulingProposals: {
                include: {
                    originalSlot: true,
                    proposedSlot: true,
                },
                orderBy: { createdAt: 'desc' },
            },
        },
        orderBy: { createdAt: 'desc' },
    });
    res.json({ bookings });
});
router.get('/notifications', async (req, res) => {
    const notifications = await prisma.notification.findMany({
        where: { farmerId: req.user.farmerProfileId },
        include: {
            booking: {
                select: { bookingToken: true, bookingDate: true, slotWindow: true },
            },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
    });
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ notifications, unreadCount });
});
router.put('/notifications/:id/read', async (req, res) => {
    const notif = await prisma.notification.findFirst({
        where: { id: String(req.params.id), farmerId: req.user.farmerProfileId },
    });
    if (!notif) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
    }
    const updated = await prisma.notification.update({
        where: { id: notif.id },
        data: { isRead: true },
    });
    res.json({ notification: updated });
});
router.put('/notifications/read-all', async (req, res) => {
    await prisma.notification.updateMany({
        where: { farmerId: req.user.farmerProfileId, isRead: false },
        data: { isRead: true },
    });
    res.json({ success: true });
});
export default router;
