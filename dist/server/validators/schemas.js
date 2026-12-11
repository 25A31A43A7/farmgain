import { z } from 'zod';
import { isValidIndianMobile } from '../utils/helpers.js';
export const mobileSchema = z
    .string()
    .trim()
    .refine(isValidIndianMobile, 'Enter a valid 10-digit Indian mobile number starting with 6–9.');
export const languageSchema = z.enum(['en-IN', 'te-IN', 'hi-IN']).default('en-IN');
export const registerFarmerSchema = z.object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
    mobile: mobileSchema,
    password: z.string().min(6, 'Password must be at least 6 characters').max(100),
    village: z.string().trim().min(2, 'Village is required').max(100),
    mandal: z.string().trim().min(2, 'Mandal is required').max(100),
    district: z.string().trim().min(2, 'District is required').max(100),
    state: z.string().trim().min(2).max(100).default('Andhra Pradesh'),
    preferredLanguage: languageSchema,
    landholdingAcres: z.coerce.number().min(0).max(500).optional(),
    vehicleType: z.enum(['TRACTOR', 'MINI_TRUCK', 'BULLOCK_CART', 'TRUCK', 'AUTO', 'OTHER']).default('TRACTOR'),
    vehicleNumber: z.string().trim().max(25).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
});
export const loginSchema = z.object({
    mobile: mobileSchema,
    password: z.string().min(1, 'Password is required'),
});
export const updateFarmerProfileSchema = z.object({
    fullName: z.string().trim().min(2).max(100).optional(),
    preferredLanguage: z.enum(['en-IN', 'te-IN', 'hi-IN']).optional(),
    village: z.string().trim().min(2).max(100).optional(),
    mandal: z.string().trim().min(2).max(100).optional(),
    district: z.string().trim().min(2).max(100).optional(),
    state: z.string().trim().min(2).max(100).optional(),
    landholdingAcres: z.coerce.number().min(0).max(500).nullable().optional(),
    vehicleType: z.enum(['TRACTOR', 'MINI_TRUCK', 'BULLOCK_CART', 'TRUCK', 'AUTO', 'OTHER']).optional(),
    vehicleNumber: z.string().trim().max(25).nullable().optional(),
    latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
    longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
    preferences: z
        .object({
        autoRescheduleEnabled: z.boolean().optional(),
        allowPreponement: z.boolean().optional(),
        allowPostponement: z.boolean().optional(),
        maxShiftHours: z.coerce.number().int().min(1).max(24).optional(),
        smsNotificationsEnabled: z.boolean().optional(),
        preferredBagWeightKg: z.coerce.number().min(10).max(100).optional(),
    })
        .optional(),
});
export const createBookingSchema = z.object({
    centreId: z.string().min(1),
    slotId: z.string().min(1),
    commodityId: z.string().min(1),
    enteredQty: z.coerce.number().positive('Quantity must be greater than zero').max(50000),
    enteredUnit: z.enum(['KG', 'QUINTAL', 'TONNE', 'BAG', 'MAUND']),
    bagWeightKg: z.coerce.number().min(10).max(100).optional(),
    maundWeightKg: z.coerce.number().min(10).max(100).optional(),
    arrivalNotes: z.string().trim().max(300).optional(),
    smsConsent: z.boolean().default(true),
});
export const createProposalSchema = z.object({
    bookingId: z.string().min(1),
    proposedSlotId: z.string().min(1),
    proposalType: z.enum(['PREPONEMENT', 'POSTPONEMENT', 'OPERATOR_ADJUSTMENT']),
    reason: z.string().trim().min(3).max(300),
    expiresInMinutes: z.coerce.number().int().min(5).max(1440).default(120),
    isForcedEmergency: z.boolean().default(false),
});
export const updateSlotSchema = z.object({
    status: z.enum(['AVAILABLE', 'FULL', 'MAINTENANCE', 'CLOSED']).optional(),
    maxVehicles: z.coerce.number().int().min(0).max(100).optional(),
    maxQuantityQtl: z.coerce.number().min(0).max(5000).optional(),
    maintenanceNote: z.string().trim().max(250).nullable().optional(),
});
export const weighbridgeStageSchema = z.object({
    bookingId: z.string().min(1),
    stage: z.coerce.number().int().min(1).max(5),
    vehicleVerified: z.boolean().optional(),
    grossWeightKg: z.coerce.number().positive().max(100000).optional(),
    moisturePct: z.coerce.number().min(0).max(60).optional(),
    foreignMatterPct: z.coerce.number().min(0).max(30).optional(),
    qualityGrade: z.enum(['FAQ', 'GRADE_A', 'BELOW_FAQ_DEDUCTED', 'REJECTED']).optional(),
    deductionPct: z.coerce.number().min(0).max(50).optional(),
    qualityNotes: z.string().trim().max(300).optional(),
    tareWeightKg: z.coerce.number().positive().max(60000).optional(),
});
export const createCommoditySchema = z.object({
    code: z.string().trim().min(2).max(30),
    nameEn: z.string().trim().min(2).max(100),
    nameTe: z.string().trim().min(2).max(100),
    nameHi: z.string().trim().min(2).max(100),
    mspPerQuintal: z.coerce.number().positive().max(100000),
    bagWeightKg: z.coerce.number().min(10).max(100).default(50),
    maundWeightKg: z.coerce.number().min(10).max(100).default(40),
    maxMoisturePct: z.coerce.number().min(5).max(35).default(17),
    qualityRequirements: z.string().trim().min(3).max(300),
    activeSeason: z.string().trim().min(2).max(80),
    dataSource: z.string().trim().min(2).max(150).default('Admin Demo Configuration'),
});
export const sendSmsSchema = z.object({
    farmerId: z.string().min(1).optional(),
    bookingId: z.string().min(1).optional(),
    eventType: z.string().trim().min(2).max(60).default('CUSTOM_ALERT'),
    message: z.string().trim().min(3).max(500),
    preferredLanguage: z.enum(['en-IN', 'te-IN', 'hi-IN']).optional(),
});
export const aiChatSchema = z.object({
    message: z.string().trim().min(1).max(1000),
    language: z.enum(['en-IN', 'te-IN', 'hi-IN']).default('en-IN'),
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
});
