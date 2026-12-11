import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../utils/prisma.js';
import { normalizeIndianMobile } from '../utils/helpers.js';
import { authRateLimiter, clearAuthCookie, requireAuth, setAuthCookie, signSessionToken, } from '../middleware/auth.js';
import { loginSchema, registerFarmerSchema } from '../validators/schemas.js';
import { recordAuditLog } from '../utils/audit.js';
const router = Router();
router.post('/register', authRateLimiter, async (req, res) => {
    try {
        const parsed = registerFarmerSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
            return;
        }
        const data = parsed.data;
        const mobile = normalizeIndianMobile(data.mobile);
        const existing = await prisma.user.findUnique({ where: { mobile } });
        if (existing) {
            res.status(409).json({ error: 'An account with this Indian mobile number already exists.' });
            return;
        }
        const passwordHash = await bcrypt.hash(data.password, 10);
        const user = await prisma.$transaction(async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    fullName: data.fullName,
                    mobile,
                    passwordHash,
                    role: 'FARMER',
                    preferredLanguage: data.preferredLanguage,
                    isDemoAccount: false,
                },
            });
            const farmerProfile = await tx.farmerProfile.create({
                data: {
                    userId: createdUser.id,
                    village: data.village,
                    mandal: data.mandal,
                    district: data.district,
                    state: data.state,
                    landholdingAcres: data.landholdingAcres ?? null,
                    vehicleType: data.vehicleType,
                    vehicleNumber: data.vehicleNumber || null,
                    latitude: data.latitude ?? null,
                    longitude: data.longitude ?? null,
                    verificationTier: 'DEMO_BASIC',
                },
            });
            await tx.farmerPreference.create({
                data: {
                    farmerId: farmerProfile.id,
                    autoRescheduleEnabled: false,
                    allowPreponement: true,
                    allowPostponement: false,
                    maxShiftHours: 4,
                    smsNotificationsEnabled: true,
                    preferredBagWeightKg: 50,
                },
            });
            return { createdUser, farmerProfile };
        });
        const token = signSessionToken({ userId: user.createdUser.id, role: 'FARMER' });
        setAuthCookie(res, token);
        await recordAuditLog({
            actorUserId: user.createdUser.id,
            actorRole: 'FARMER',
            action: 'FARMER_REGISTERED',
            entityType: 'User',
            entityId: user.createdUser.id,
            details: { district: data.district, mandal: data.mandal },
            ipAddress: req.ip,
        });
        res.status(201).json({
            user: {
                id: user.createdUser.id,
                fullName: user.createdUser.fullName,
                mobile: user.createdUser.mobile,
                role: user.createdUser.role,
                preferredLanguage: user.createdUser.preferredLanguage,
                isDemoAccount: user.createdUser.isDemoAccount,
                farmerProfileId: user.farmerProfile.id,
            },
        });
    }
    catch (err) {
        console.error('[AuthRegister]', err);
        res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
});
router.post('/login', authRateLimiter, async (req, res) => {
    try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
            return;
        }
        const mobile = normalizeIndianMobile(parsed.data.mobile);
        const user = await prisma.user.findUnique({
            where: { mobile },
            include: {
                farmerProfile: true,
                operatorProfile: { include: { centre: true } },
                adminProfile: true,
            },
        });
        if (!user) {
            res.status(401).json({ error: 'Invalid mobile number or password.' });
            return;
        }
        const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!valid) {
            res.status(401).json({ error: 'Invalid mobile number or password.' });
            return;
        }
        const token = signSessionToken({ userId: user.id, role: user.role });
        setAuthCookie(res, token);
        await recordAuditLog({
            actorUserId: user.id,
            actorRole: user.role,
            action: 'USER_LOGIN',
            entityType: 'User',
            entityId: user.id,
            details: { isDemoAccount: user.isDemoAccount },
            ipAddress: req.ip,
        });
        res.json({
            user: {
                id: user.id,
                fullName: user.fullName,
                mobile: user.mobile,
                role: user.role,
                preferredLanguage: user.preferredLanguage,
                isDemoAccount: user.isDemoAccount,
                farmerProfileId: user.farmerProfile?.id,
                operatorProfileId: user.operatorProfile?.id,
                operatorCentreId: user.operatorProfile?.centreId,
                operatorCentreName: user.operatorProfile?.centre?.nameEn,
                adminProfileId: user.adminProfile?.id,
            },
        });
    }
    catch (err) {
        console.error('[AuthLogin]', err);
        res.status(500).json({ error: 'Login failed.' });
    }
});
router.post('/logout', (req, res) => {
    clearAuthCookie(res);
    res.json({ success: true, message: 'Logged out of FarmGain.' });
});
router.get('/me', requireAuth, async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        include: {
            farmerProfile: { include: { preference: true } },
            operatorProfile: { include: { centre: true } },
            adminProfile: true,
        },
    });
    if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
    }
    res.json({
        user: {
            id: user.id,
            fullName: user.fullName,
            mobile: user.mobile,
            role: user.role,
            preferredLanguage: user.preferredLanguage,
            isDemoAccount: user.isDemoAccount,
            farmerProfile: user.farmerProfile,
            operatorProfile: user.operatorProfile,
            adminProfile: user.adminProfile,
        },
    });
});
export default router;
