import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { sendSmsSchema } from '../validators/schemas.js';
import { buildSimpleEventMessages, createAndDispatchNotification, retryFailedNotification, } from '../services/notificationService.js';
import { verifyWebhookSignature } from '../providers/smsProvider.js';
const router = Router();
router.post('/sms', requireAuth, requireRole('OPERATOR', 'ADMIN'), async (req, res) => {
    try {
        const parsed = sendSmsSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid SMS payload' });
            return;
        }
        let farmerId = parsed.data.farmerId;
        let bookingId = parsed.data.bookingId;
        if (!farmerId && bookingId) {
            const b = await prisma.booking.findUnique({ where: { id: bookingId } });
            if (b)
                farmerId = b.farmerId;
        }
        if (!farmerId) {
            res.status(400).json({ error: 'farmerId or valid bookingId is required.' });
            return;
        }
        const farmer = await prisma.farmerProfile.findUnique({
            where: { id: farmerId },
            include: { user: true },
        });
        if (!farmer) {
            res.status(404).json({ error: 'Farmer not found.' });
            return;
        }
        const lang = (parsed.data.preferredLanguage ||
            farmer.user.preferredLanguage);
        const notification = await createAndDispatchNotification({
            farmerId: farmer.id,
            bookingId: bookingId ?? null,
            eventType: parsed.data.eventType,
            preferredLanguage: lang,
            mobile: farmer.user.mobile,
            sendSms: true,
            content: buildSimpleEventMessages({
                eventType: parsed.data.eventType,
                detailEn: parsed.data.message,
                detailTe: parsed.data.message,
                detailHi: parsed.data.message,
            }),
        });
        res.status(201).json({ notification });
    }
    catch (err) {
        console.error('[SendSms]', err);
        res.status(500).json({ error: 'Failed to dispatch notification.' });
    }
});
router.get('/history', requireAuth, async (req, res) => {
    const whereClause = req.user.role === 'FARMER'
        ? { farmerId: req.user.farmerProfileId }
        : req.user.role === 'OPERATOR'
            ? { booking: { centreId: req.user.operatorCentreId } }
            : {};
    const notifications = await prisma.notification.findMany({
        where: whereClause,
        include: {
            farmer: { include: { user: { select: { fullName: true, mobile: true } } } },
            booking: { select: { bookingToken: true, centreId: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 150,
    });
    const stats = {
        total: notifications.length,
        pending: notifications.filter((n) => n.deliveryStatus === 'PENDING').length,
        sent: notifications.filter((n) => n.deliveryStatus === 'SENT').length,
        delivered: notifications.filter((n) => n.deliveryStatus === 'DELIVERED').length,
        failed: notifications.filter((n) => n.deliveryStatus === 'FAILED').length,
        simulated: notifications.filter((n) => n.deliveryStatus === 'SIMULATED').length,
    };
    res.json({ notifications, stats });
});
router.get('/status/:id', requireAuth, async (req, res) => {
    const notif = await prisma.notification.findUnique({
        where: { id: String(req.params.id) },
    });
    if (!notif) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
    }
    if (req.user.role === 'FARMER' && notif.farmerId !== req.user.farmerProfileId) {
        res.status(403).json({ error: 'Unauthorized.' });
        return;
    }
    res.json({ notification: notif });
});
router.post('/:id/retry', requireAuth, requireRole('OPERATOR', 'ADMIN'), async (req, res) => {
    try {
        const updated = await retryFailedNotification(String(req.params.id));
        res.json({ notification: updated });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : 'Retry failed.';
        res.status(400).json({ error: msg });
    }
});
// Provider delivery webhook (MSG91 / Twilio) with signature verification
router.post('/webhook', async (req, res) => {
    const provider = String(req.body.provider || req.headers['x-sms-provider'] || 'MSG91').toUpperCase();
    const signatureHeader = String(req.headers['x-msg91-signature'] || req.headers['x-twilio-signature'] || '');
    const rawBody = JSON.stringify(req.body || {});
    if (!verifyWebhookSignature({ provider, signatureHeader, rawBody })) {
        res.status(401).json({ error: 'Invalid or unconfigured webhook signature.' });
        return;
    }
    const providerMessageId = String(req.body.requestId || req.body.MessageSid || '');
    const deliveryStatusRaw = String(req.body.status || req.body.MessageStatus || '').toUpperCase();
    const mappedStatus = deliveryStatusRaw === 'DELIVERED' || deliveryStatusRaw === '1'
        ? 'DELIVERED'
        : deliveryStatusRaw === 'FAILED' || deliveryStatusRaw === 'UNDELIVERED'
            ? 'FAILED'
            : 'SENT';
    if (!providerMessageId) {
        res.status(400).json({ error: 'Missing provider message ID.' });
        return;
    }
    const notif = await prisma.notification.findFirst({
        where: { providerMessageId },
    });
    if (!notif) {
        res.status(404).json({ error: 'Notification matching providerMessageId not found.' });
        return;
    }
    const updated = await prisma.notification.update({
        where: { id: notif.id },
        data: { deliveryStatus: mappedStatus },
    });
    res.json({ notification: updated });
});
export default router;
