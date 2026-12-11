import { prisma } from '../utils/prisma.js';
import { generateReceiptNumber, generateSettlementReference, } from '../utils/helpers.js';
import { buildSimpleEventMessages, createAndDispatchNotification } from './notificationService.js';
import { recordAuditLog } from '../utils/audit.js';
export async function processWeighbridgeStage(params) {
    const result = await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.findUnique({
            where: { id: params.bookingId },
            include: {
                centre: true,
                commodity: { include: { mspRecords: { orderBy: { effectiveDate: 'desc' }, take: 1 } } },
                farmer: { include: { user: true } },
                weighbridgeRecord: true,
            },
        });
        if (!booking)
            throw new Error('Booking not found.');
        if (params.actorRole === 'OPERATOR' && booking.centreId !== params.operatorCentreId) {
            throw new Error('Unauthorized: booking does not belong to your assigned procurement centre.');
        }
        if (booking.status === 'CANCELLED') {
            throw new Error('Cannot process a cancelled booking.');
        }
        let record = booking.weighbridgeRecord;
        const now = new Date();
        if (params.stage === 1) {
            if (record && record.stage > 1) {
                throw new Error('Vehicle arrival already completed.');
            }
            record = record
                ? await tx.weighbridgeRecord.update({
                    where: { id: record.id },
                    data: {
                        stage: 1,
                        arrivedAt: now,
                        vehicleVerified: params.vehicleVerified ?? true,
                    },
                })
                : await tx.weighbridgeRecord.create({
                    data: {
                        bookingId: booking.id,
                        centreId: booking.centreId,
                        operatorId: params.operatorProfileId,
                        stage: 1,
                        arrivedAt: now,
                        vehicleVerified: params.vehicleVerified ?? true,
                    },
                });
            await tx.booking.update({
                where: { id: booking.id },
                data: { status: 'ARRIVED', procurementStatus: 'ARRIVED' },
            });
        }
        else if (params.stage === 2) {
            if (!record || record.stage < 1) {
                throw new Error('Stage 1 (Vehicle Arrival) must be completed first.');
            }
            if (!params.grossWeightKg || params.grossWeightKg <= 0) {
                throw new Error('Valid gross vehicle weight (kg) is required for Stage 2.');
            }
            record = await tx.weighbridgeRecord.update({
                where: { id: record.id },
                data: {
                    stage: Math.max(record.stage, 2),
                    grossWeightKg: params.grossWeightKg,
                    grossWeighedAt: now,
                },
            });
            await tx.booking.update({
                where: { id: booking.id },
                data: { status: 'PROCESSING', procurementStatus: 'GROSS_WEIGHED' },
            });
        }
        else if (params.stage === 3) {
            if (!record || record.stage < 2 || !record.grossWeightKg) {
                throw new Error('Stage 2 (Gross Weight) must be completed first.');
            }
            if (typeof params.moisturePct !== 'number') {
                throw new Error('Moisture percentage is required for Stage 3 quality check.');
            }
            const maxMoisture = booking.commodity.maxMoisturePct;
            const excessMoisture = Math.max(0, params.moisturePct - maxMoisture);
            const suggestedDeduction = typeof params.deductionPct === 'number'
                ? params.deductionPct
                : Math.min(15, Math.round(excessMoisture * 1.5 * 10) / 10);
            const computedGrade = params.qualityGrade ||
                (params.moisturePct <= maxMoisture ? 'FAQ' : 'BELOW_FAQ_DEDUCTED');
            record = await tx.weighbridgeRecord.update({
                where: { id: record.id },
                data: {
                    stage: Math.max(record.stage, 3),
                    moisturePct: params.moisturePct,
                    foreignMatterPct: params.foreignMatterPct ?? 0.5,
                    qualityGrade: computedGrade,
                    deductionPct: suggestedDeduction,
                    qualityNotes: params.qualityNotes ||
                        (excessMoisture > 0
                            ? `Moisture ${params.moisturePct}% exceeds limit ${maxMoisture}%. Deduction ${suggestedDeduction}% applied.`
                            : `Meets FAQ norms (moisture ${params.moisturePct}% <= ${maxMoisture}%).`),
                    qualityCheckedAt: now,
                },
            });
            await tx.booking.update({
                where: { id: booking.id },
                data: { status: 'PROCESSING', procurementStatus: 'QUALITY_CHECKED' },
            });
        }
        else if (params.stage === 4) {
            if (!record || record.stage < 3 || !record.grossWeightKg) {
                throw new Error('Stage 3 (Quality & Moisture Assessment) must be completed first.');
            }
            if (!params.tareWeightKg || params.tareWeightKg <= 0) {
                throw new Error('Valid tare vehicle weight (kg) is required for Stage 4.');
            }
            if (params.tareWeightKg >= record.grossWeightKg) {
                throw new Error('Tare weight must be strictly less than gross loaded weight.');
            }
            const netWeightKg = Math.round((record.grossWeightKg - params.tareWeightKg) * 100) / 100;
            const netQuantityQuintals = Math.round((netWeightKg / 100) * 100) / 100;
            const deductionFactor = 1 - (record.deductionPct ?? 0) / 100;
            const payableQuantityQuintals = Math.round(netQuantityQuintals * deductionFactor * 100) / 100;
            record = await tx.weighbridgeRecord.update({
                where: { id: record.id },
                data: {
                    stage: Math.max(record.stage, 4),
                    tareWeightKg: params.tareWeightKg,
                    tareWeighedAt: now,
                    netWeightKg,
                    netQuantityQuintals,
                    payableQuantityQuintals,
                },
            });
            await tx.booking.update({
                where: { id: booking.id },
                data: { status: 'PROCESSING', procurementStatus: 'TARE_WEIGHED' },
            });
        }
        else if (params.stage === 5) {
            if (!record ||
                record.stage < 4 ||
                record.netQuantityQuintals == null ||
                record.payableQuantityQuintals == null) {
                throw new Error('Stage 4 (Tare Weight & Net Weight) must be completed first.');
            }
            if (record.completedAt) {
                throw new Error('Procurement already completed for this booking.');
            }
            const netQuantityQuintals = record.netQuantityQuintals;
            const payableQuantityQuintals = record.payableQuantityQuintals;
            const mspRate = booking.commodity.mspRecords[0]?.mspPerQuintal ?? 2300;
            const finalPayableInr = Math.round(payableQuantityQuintals * mspRate * 100) / 100;
            const receiptNumber = generateReceiptNumber();
            record = await tx.weighbridgeRecord.update({
                where: { id: record.id },
                data: {
                    stage: 5,
                    finalPayableInr,
                    receiptNumber,
                    completedAt: now,
                },
            });
            const transaction = await tx.procurementTransaction.create({
                data: {
                    bookingId: booking.id,
                    weighbridgeRecordId: record.id,
                    farmerId: booking.farmerId,
                    centreId: booking.centreId,
                    commodityId: booking.commodityId,
                    netQuantityQuintals,
                    mspPerQuintal: mspRate,
                    estimatedAmountInr: booking.estimatedPayoutInr,
                    finalPayableInr,
                    settlementReference: generateSettlementReference(),
                    settlementStatus: 'SETTLED_DEMO',
                    settledAt: now,
                    isDemoSimulation: true,
                },
            });
            await tx.booking.update({
                where: { id: booking.id },
                data: { status: 'COMPLETED', procurementStatus: 'COMPLETED' },
            });
            return { booking, record, transaction };
        }
        return { booking, record, transaction: null };
    });
    await recordAuditLog({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: `WEIGHBRIDGE_STAGE_${params.stage}`,
        entityType: 'WeighbridgeRecord',
        entityId: result.record?.id || params.bookingId,
        details: {
            bookingId: params.bookingId,
            bookingToken: result.booking.bookingToken,
            stage: params.stage,
            receiptNumber: result.record?.receiptNumber,
        },
    });
    // Notify farmer of stage milestones (1, 3, 5)
    const user = result.booking.farmer.user;
    if (params.stage === 1 || params.stage === 5) {
        const isFinal = params.stage === 5;
        await createAndDispatchNotification({
            farmerId: result.booking.farmerId,
            bookingId: result.booking.id,
            eventType: isFinal ? 'PROCUREMENT_COMPLETED' : 'WEIGHBRIDGE_PROGRESS',
            preferredLanguage: user.preferredLanguage,
            mobile: user.mobile,
            sendSms: isFinal && result.booking.smsConsent,
            dedupKey: `wb-${result.booking.id}-stage-${params.stage}`,
            content: buildSimpleEventMessages({
                eventType: isFinal ? 'PROCUREMENT_COMPLETED' : 'WEIGHBRIDGE_PROGRESS',
                token: result.booking.bookingToken,
                detailEn: isFinal
                    ? `Procurement completed! Net qty: ${result.record?.netQuantityQuintals} Qtl. Final Demo DBT Payable: Rs.${result.record?.finalPayableInr}. Receipt: ${result.record?.receiptNumber}.`
                    : `Vehicle arrival verified at ${result.booking.centre.nameEn} for weighbridge intake.`,
                detailTe: isFinal
                    ? `కొనుగోలు పూర్తయింది! నికర పరిమాణం: ${result.record?.netQuantityQuintals} క్వింటాళ్ళు. తుది డెమో DBT మొత్తం: రూ.${result.record?.finalPayableInr}. రసీదు: ${result.record?.receiptNumber}.`
                    : `${result.booking.centre.nameTe} వద్ద మీ వాహన రాక నిర్ధారించబడింది.`,
                detailHi: isFinal
                    ? `खरीद पूर्ण हुई! शुद्ध मात्रा: ${result.record?.netQuantityQuintals} क्विंटल. अंतिम डेमो DBT राशि: रु.${result.record?.finalPayableInr}. रसीद: ${result.record?.receiptNumber}.`
                    : `${result.booking.centre.nameHi} पर आपका वाहन आगमन सत्यापित हो गया है।`,
            }),
        });
    }
    return result;
}
