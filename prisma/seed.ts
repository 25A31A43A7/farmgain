import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { addDaysISO, formatTimeWindowLabel, getTodayDateISO } from '../server/utils/helpers.js';

const prisma = new PrismaClient();

async function seed() {
  console.log('Seeding FarmGain database...');

  // Clean existing records in dependency order for idempotent re-seeding
  await prisma.auditLog.deleteMany();
  await prisma.procurementTransaction.deleteMany();
  await prisma.weighbridgeRecord.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.reschedulingProposal.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.slotCapacity.deleteMany();
  await prisma.slot.deleteMany();
  await prisma.farmerPreference.deleteMany();
  await prisma.operatorProfile.deleteMany();
  await prisma.adminProfile.deleteMany();
  await prisma.farmerProfile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.mSPRecord.deleteMany();
  await prisma.commodity.deleteMany();
  await prisma.procurementCentre.deleteMany();
  await prisma.systemConfig.deleteMany();

  const today = getTodayDateISO();
  const tomorrow = addDaysISO(today, 1);
  const yesterday = addDaysISO(today, -1);

  // 1. System configuration
  await prisma.systemConfig.createMany({
    data: [
      {
        key: 'DEFAULT_BAG_WEIGHT_KG',
        value: '50',
        description: 'Default standard grain bag weight in kilograms (configurable per crop/farmer)',
      },
      {
        key: 'DEFAULT_MAUND_WEIGHT_KG',
        value: '40',
        description: 'Standard Indian maund conversion factor in kilograms',
      },
      {
        key: 'PROPOSAL_EXPIRY_MINUTES',
        value: '120',
        description: 'Default hold expiry duration for smart slot rescheduling proposals',
      },
      {
        key: 'DEMO_MODE_DISCLAIMER',
        value: 'ENABLED',
        description: 'Marks seeded MSP values, impact stats, SMS simulations, and DBT settlements as demo data',
      },
    ],
  });

  // 2. Commodities & Sample Demo MSP Records
  const now = new Date();
  const paddyA = await prisma.commodity.create({
    data: {
      code: 'PADDY_A',
      nameEn: 'Paddy Grade A',
      nameTe: 'వరి గ్రేడ్ A',
      nameHi: 'धान ग्रेड A',
      unit: 'Quintal',
      bagWeightKg: 50,
      maundWeightKg: 40,
      maxMoisturePct: 17,
      qualityRequirements: 'Clean FAQ grain, max 17% moisture, max 1% inorganic foreign matter',
      activeSeason: 'Kharif 2026-27 (Demo)',
      effectiveDate: now,
      dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
      verificationStatus: 'DEMO_SAMPLE',
      mspRecords: {
        create: {
          mspPerQuintal: 2320,
          season: 'Kharif 2026-27 (Demo)',
          effectiveDate: now,
          dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
          isDemoSample: true,
          verificationStatus: 'DEMO_SAMPLE',
        },
      },
    },
  });

  const paddyCommon = await prisma.commodity.create({
    data: {
      code: 'PADDY_C',
      nameEn: 'Paddy Common',
      nameTe: 'వరి సాధారణ',
      nameHi: 'धान सामान्य',
      unit: 'Quintal',
      bagWeightKg: 50,
      maundWeightKg: 40,
      maxMoisturePct: 17,
      qualityRequirements: 'Standard FAQ paddy, max 17% moisture, max 2% damaged/discoloured grain',
      activeSeason: 'Kharif 2026-27 (Demo)',
      effectiveDate: now,
      dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
      verificationStatus: 'DEMO_SAMPLE',
      mspRecords: {
        create: {
          mspPerQuintal: 2300,
          season: 'Kharif 2026-27 (Demo)',
          effectiveDate: now,
          dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
          isDemoSample: true,
          verificationStatus: 'DEMO_SAMPLE',
        },
      },
    },
  });

  const maize = await prisma.commodity.create({
    data: {
      code: 'MAIZE',
      nameEn: 'Maize',
      nameTe: 'మొక్కజొన్న',
      nameHi: 'मक्का',
      unit: 'Quintal',
      bagWeightKg: 50,
      maundWeightKg: 40,
      maxMoisturePct: 14,
      qualityRequirements: 'Yellow/white dry maize kernels, max 14% moisture, aflatoxin-free',
      activeSeason: 'Kharif 2026-27 (Demo)',
      effectiveDate: now,
      dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
      verificationStatus: 'DEMO_SAMPLE',
      mspRecords: {
        create: {
          mspPerQuintal: 2225,
          season: 'Kharif 2026-27 (Demo)',
          effectiveDate: now,
          dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
          isDemoSample: true,
          verificationStatus: 'DEMO_SAMPLE',
        },
      },
    },
  });

  const blackGram = await prisma.commodity.create({
    data: {
      code: 'BLACK_GRAM',
      nameEn: 'Black Gram',
      nameTe: 'మినుములు',
      nameHi: 'उड़द',
      unit: 'Quintal',
      bagWeightKg: 50,
      maundWeightKg: 40,
      maxMoisturePct: 12,
      qualityRequirements: 'Bold dry pulse grain, max 12% moisture, max 2% admixture',
      activeSeason: 'Rabi/Kharif 2026-27 (Demo)',
      effectiveDate: now,
      dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
      verificationStatus: 'DEMO_SAMPLE',
      mspRecords: {
        create: {
          mspPerQuintal: 7400,
          season: 'Rabi/Kharif 2026-27 (Demo)',
          effectiveDate: now,
          dataSource: 'FarmGain Demo Reference Schedule (Sample Only)',
          isDemoSample: true,
          verificationStatus: 'DEMO_SAMPLE',
        },
      },
    },
  });

  // 3. Procurement Centres (Rajahmundry, Tirupati, Vijayawada, Guntur)
  const rajahmundryApmc = await prisma.procurementCentre.create({
    data: {
      code: 'RJY-APMC-01',
      nameEn: 'Rajahmundry APMC Yard',
      nameTe: 'రాజమండ్రి APMC యార్డ్',
      nameHi: 'राजमुंदरी APMC यार्ड',
      centreType: 'APMC',
      latitude: 17.0005,
      longitude: 81.804,
      address: 'Market Yard Road, Morampudi, Rajahmundry, Andhra Pradesh 533107',
      district: 'East Godavari',
      state: 'Andhra Pradesh',
      contactNumber: '9876500001',
      verificationStatus: 'VERIFIED',
      operationalStatus: 'OPEN',
      dailyIntakeCapacityQtl: 1600,
      currentIntakeQtl: 140,
      weighbridgeBays: 4,
      openHour: 8,
      closeHour: 18,
      slotDurationMinutes: 120,
      maxVehiclesPerSlot: 6,
      maxQtyPerSlotQtl: 350,
      acceptedCommoditiesJson: JSON.stringify(['PADDY_A', 'PADDY_C', 'MAIZE', 'BLACK_GRAM']),
      estimatedQueueMinutes: 18,
    },
  });

  const kadiyamRbk = await prisma.procurementCentre.create({
    data: {
      code: 'KDM-RBK-02',
      nameEn: 'Kadiyam RBK Procurement Centre',
      nameTe: 'కడియం RBK కొనుగోలు కేంద్రం',
      nameHi: 'कडियम RBK खरीद केंद्र',
      centreType: 'RBK',
      latitude: 16.9125,
      longitude: 81.829,
      address: 'Main Canal Road, Kadiyam Mandal, East Godavari 533126',
      district: 'East Godavari',
      state: 'Andhra Pradesh',
      contactNumber: '9876500011',
      verificationStatus: 'VERIFIED',
      operationalStatus: 'OPEN',
      dailyIntakeCapacityQtl: 900,
      currentIntakeQtl: 60,
      weighbridgeBays: 2,
      openHour: 8,
      closeHour: 18,
      slotDurationMinutes: 120,
      maxVehiclesPerSlot: 4,
      maxQtyPerSlotQtl: 200,
      acceptedCommoditiesJson: JSON.stringify(['PADDY_A', 'PADDY_C']),
      estimatedQueueMinutes: 12,
    },
  });

  const vijayawadaApmc = await prisma.procurementCentre.create({
    data: {
      code: 'VJA-APMC-03',
      nameEn: 'Vijayawada APMC Mandi',
      nameTe: 'విజయవాడ APMC మండి',
      nameHi: 'विजयवाड़ा APMC मंडी',
      centreType: 'APMC',
      latitude: 16.5062,
      longitude: 80.648,
      address: 'Gollapudi Agricultural Market Complex, Vijayawada 521225',
      district: 'NTR',
      state: 'Andhra Pradesh',
      contactNumber: '9876500002',
      verificationStatus: 'VERIFIED',
      operationalStatus: 'OPEN',
      dailyIntakeCapacityQtl: 1800,
      currentIntakeQtl: 220,
      weighbridgeBays: 5,
      openHour: 8,
      closeHour: 18,
      slotDurationMinutes: 120,
      maxVehiclesPerSlot: 8,
      maxQtyPerSlotQtl: 400,
      acceptedCommoditiesJson: JSON.stringify(['PADDY_A', 'PADDY_C', 'MAIZE', 'BLACK_GRAM']),
      estimatedQueueMinutes: 20,
    },
  });

  const gunturPacs = await prisma.procurementCentre.create({
    data: {
      code: 'GNT-PACS-04',
      nameEn: 'Guntur PACS Grain Hub',
      nameTe: 'గుంటూరు PACS ధాన్య కేంద్రం',
      nameHi: 'गुंटूर PACS अनाज केंद्र',
      centreType: 'PACS',
      latitude: 16.3067,
      longitude: 80.4365,
      address: 'Etukur Bypass, Guntur, Andhra Pradesh 522003',
      district: 'Guntur',
      state: 'Andhra Pradesh',
      contactNumber: '9876500014',
      verificationStatus: 'VERIFIED',
      operationalStatus: 'CONGESTED',
      dailyIntakeCapacityQtl: 1100,
      currentIntakeQtl: 780,
      weighbridgeBays: 3,
      openHour: 8,
      closeHour: 18,
      slotDurationMinutes: 120,
      maxVehiclesPerSlot: 5,
      maxQtyPerSlotQtl: 250,
      acceptedCommoditiesJson: JSON.stringify(['PADDY_A', 'MAIZE', 'BLACK_GRAM']),
      estimatedQueueMinutes: 55,
    },
  });

  const tirupatiApmc = await prisma.procurementCentre.create({
    data: {
      code: 'TPT-APMC-05',
      nameEn: 'Tirupati APMC Depot',
      nameTe: 'తిరుపతి APMC డిపో',
      nameHi: 'तिरुपति APMC डिपो',
      centreType: 'APMC',
      latitude: 13.6288,
      longitude: 79.4192,
      address: 'Renigunta Industrial Estate Link Road, Tirupati 517506',
      district: 'Tirupati',
      state: 'Andhra Pradesh',
      contactNumber: '9876500015',
      verificationStatus: 'VERIFIED',
      operationalStatus: 'OPEN',
      dailyIntakeCapacityQtl: 1400,
      currentIntakeQtl: 95,
      weighbridgeBays: 4,
      openHour: 8,
      closeHour: 18,
      slotDurationMinutes: 120,
      maxVehiclesPerSlot: 6,
      maxQtyPerSlotQtl: 300,
      acceptedCommoditiesJson: JSON.stringify(['PADDY_A', 'PADDY_C', 'MAIZE', 'BLACK_GRAM']),
      estimatedQueueMinutes: 15,
    },
  });

  await prisma.procurementCentre.create({
    data: {
      code: 'TNL-COOP-06',
      nameEn: 'Tenali Cooperative Procurement Point',
      nameTe: 'తెనాలి సహకార కొనుగోలు కేంద్రం',
      nameHi: 'तेनाली सहकारी खरीद केंद्र',
      centreType: 'OTHER',
      latitude: 16.2428,
      longitude: 80.64,
      address: 'Angalakuduru Road, Tenali, Guntur District 522211',
      district: 'Guntur',
      state: 'Andhra Pradesh',
      contactNumber: '9876500016',
      verificationStatus: 'PENDING',
      operationalStatus: 'OPEN',
      dailyIntakeCapacityQtl: 800,
      currentIntakeQtl: 0,
      weighbridgeBays: 2,
      openHour: 8,
      closeHour: 16,
      slotDurationMinutes: 120,
      maxVehiclesPerSlot: 4,
      maxQtyPerSlotQtl: 200,
      acceptedCommoditiesJson: JSON.stringify(['PADDY_A', 'PADDY_C']),
      estimatedQueueMinutes: 10,
    },
  });

  // 4. Create Slots for today & tomorrow for verified centres
  const allCentres = [rajahmundryApmc, kadiyamRbk, vijayawadaApmc, gunturPacs, tirupatiApmc];
  const slotMap: Record<string, Record<string, { id: string; label: string }>> = {};

  for (const centre of allCentres) {
    slotMap[centre.id] = {};
    for (const date of [yesterday, today, tomorrow]) {
      for (let h = centre.openHour; h + 2 <= centre.closeHour; h += 2) {
        const start = `${String(h).padStart(2, '0')}:00`;
        const end = `${String(h + 2).padStart(2, '0')}:00`;
        const label = formatTimeWindowLabel(start, end);
        const slot = await prisma.slot.create({
          data: {
            centreId: centre.id,
            date,
            windowStart: start,
            windowEnd: end,
            label,
            status: 'AVAILABLE',
            maxVehicles: centre.maxVehiclesPerSlot,
            maxQuantityQtl: centre.maxQtyPerSlotQtl,
          },
        });
        slotMap[centre.id][`${date}_${start}`] = { id: slot.id, label: slot.label };
      }
    }
  }

  // 5. Demo Users & Profiles
  const farmerHash = await bcrypt.hash('farmer123', 10);
  const operatorHash = await bcrypt.hash('operator123', 10);
  const adminHash = await bcrypt.hash('admin123', 10);

  const demoFarmerUser = await prisma.user.create({
    data: {
      fullName: 'Ramesh Naidu',
      mobile: '9876543210',
      passwordHash: farmerHash,
      role: 'FARMER',
      preferredLanguage: 'en-IN',
      isDemoAccount: true,
      farmerProfile: {
        create: {
          village: 'Kadiyam',
          mandal: 'Kadiyam',
          district: 'East Godavari',
          state: 'Andhra Pradesh',
          landholdingAcres: 4.5,
          vehicleType: 'TRACTOR',
          vehicleNumber: 'AP-05-FG-4412',
          latitude: 16.917,
          longitude: 81.825,
          verificationTier: 'DEMO_BASIC',
          preference: {
            create: {
              autoRescheduleEnabled: false,
              allowPreponement: true,
              allowPostponement: false,
              maxShiftHours: 4,
              smsNotificationsEnabled: true,
              preferredBagWeightKg: 50,
            },
          },
        },
      },
    },
    include: { farmerProfile: true },
  });

  const farmer2User = await prisma.user.create({
    data: {
      fullName: 'Lakshmi Devi',
      mobile: '9876543211',
      passwordHash: farmerHash,
      role: 'FARMER',
      preferredLanguage: 'te-IN',
      isDemoAccount: true,
      farmerProfile: {
        create: {
          village: 'Mangalagiri',
          mandal: 'Mangalagiri',
          district: 'Guntur',
          state: 'Andhra Pradesh',
          landholdingAcres: 3.2,
          vehicleType: 'MINI_TRUCK',
          vehicleNumber: 'AP-07-FG-1190',
          latitude: 16.4307,
          longitude: 80.5681,
          verificationTier: 'DEMO_BASIC',
          preference: {
            create: {
              autoRescheduleEnabled: false,
              allowPreponement: true,
              allowPostponement: true,
              maxShiftHours: 4,
              smsNotificationsEnabled: true,
              preferredBagWeightKg: 50,
            },
          },
        },
      },
    },
    include: { farmerProfile: true },
  });

  const farmer3User = await prisma.user.create({
    data: {
      fullName: 'Suresh Reddy',
      mobile: '9876543212',
      passwordHash: farmerHash,
      role: 'FARMER',
      preferredLanguage: 'hi-IN',
      isDemoAccount: true,
      farmerProfile: {
        create: {
          village: 'Chandragiri',
          mandal: 'Chandragiri',
          district: 'Tirupati',
          state: 'Andhra Pradesh',
          landholdingAcres: 6.0,
          vehicleType: 'TRUCK',
          vehicleNumber: 'AP-03-FG-8821',
          latitude: 13.584,
          longitude: 79.318,
          verificationTier: 'DEMO_BASIC',
          preference: {
            create: {
              autoRescheduleEnabled: false,
              allowPreponement: true,
              allowPostponement: false,
              maxShiftHours: 4,
              smsNotificationsEnabled: true,
              preferredBagWeightKg: 50,
            },
          },
        },
      },
    },
    include: { farmerProfile: true },
  });

  const demoOperatorUser = await prisma.user.create({
    data: {
      fullName: 'Srinivas Rao',
      mobile: '9876500001',
      passwordHash: operatorHash,
      role: 'OPERATOR',
      preferredLanguage: 'en-IN',
      isDemoAccount: true,
      operatorProfile: {
        create: {
          centreId: rajahmundryApmc.id,
          employeeCode: 'OP-RJY-01',
          designation: 'Senior Depot Weighbridge Officer',
        },
      },
    },
    include: { operatorProfile: true },
  });

  await prisma.user.create({
    data: {
      fullName: 'Kavitha Sharma',
      mobile: '9876500002',
      passwordHash: operatorHash,
      role: 'OPERATOR',
      preferredLanguage: 'hi-IN',
      isDemoAccount: true,
      operatorProfile: {
        create: {
          centreId: vijayawadaApmc.id,
          employeeCode: 'OP-VJA-02',
          designation: 'Depot Scheduling Officer',
        },
      },
    },
  });

  const demoAdminUser = await prisma.user.create({
    data: {
      fullName: 'Dr. Venkata Rao',
      mobile: '9876599999',
      passwordHash: adminHash,
      role: 'ADMIN',
      preferredLanguage: 'en-IN',
      isDemoAccount: true,
      adminProfile: {
        create: {
          district: 'East Godavari & Coastal AP Cluster',
          department: 'District Civil Supplies & Agricultural Procurement',
          employeeCode: 'ADM-AP-01',
        },
      },
    },
  });

  const demoFarmerId = demoFarmerUser.farmerProfile!.id;
  const farmer2Id = farmer2User.farmerProfile!.id;
  const farmer3Id = farmer3User.farmerProfile!.id;
  const demoOperatorId = demoOperatorUser.operatorProfile!.id;

  // 6. Seed Bookings, Weighbridge Records, Transactions & Rescheduling Proposal
  // Active confirmed booking for Demo Farmer today at 2 PM–4 PM (Rajahmundry APMC)
  const rjySlot14 = slotMap[rajahmundryApmc.id][`${today}_14:00`];
  const rjySlot10 = slotMap[rajahmundryApmc.id][`${today}_10:00`];
  const rjySlot08Yesterday = slotMap[rajahmundryApmc.id][`${yesterday}_08:00`];
  const vjaSlot10 = slotMap[vijayawadaApmc.id][`${today}_10:00`];
  const tptSlot12 = slotMap[tirupatiApmc.id][`${today}_12:00`];

  const activeBooking = await prisma.booking.create({
    data: {
      bookingToken: 'FG-D1001',
      verificationCode: 'verify-fg-d1001-demo-token',
      farmerId: demoFarmerId,
      centreId: rajahmundryApmc.id,
      slotId: rjySlot14.id,
      commodityId: paddyA.id,
      enteredQty: 60,
      enteredUnit: 'QUINTAL',
      quantityQuintals: 60,
      estimatedPayoutInr: 60 * 2320,
      bookingDate: today,
      slotWindow: rjySlot14.label,
      assignedBay: 2,
      status: 'CONFIRMED',
      procurementStatus: 'NOT_STARTED',
      arrivalNotes: 'Tractor trailer with 120 bags (50kg each)',
      smsConsent: true,
    },
  });

  await prisma.slot.update({
    where: { id: rjySlot14.id },
    data: { bookedVehicles: 1, bookedQuantityQtl: 60 },
  });

  // Preponement proposal for FG-D1001 (move from 2 PM-4 PM -> 10 AM-12 PM) with temporary hold
  await prisma.slot.update({
    where: { id: rjySlot10.id },
    data: { heldVehicles: 1, heldQuantityQtl: 60 },
  });

  const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000);
  await prisma.reschedulingProposal.create({
    data: {
      bookingId: activeBooking.id,
      farmerId: demoFarmerId,
      centreId: rajahmundryApmc.id,
      originalSlotId: rjySlot14.id,
      proposedSlotId: rjySlot10.id,
      proposalType: 'PREPONEMENT',
      reason: 'Earlier morning bay opened due to another farmer cancellation',
      status: 'PENDING',
      holdVehicles: 1,
      holdQuantityQtl: 60,
      expiresAt,
      proposedByUserId: demoOperatorUser.id,
    },
  });

  // Booking 2 at Rajahmundry APMC (Lakshmi Devi - arrived/ready for weighbridge demo)
  const booking2 = await prisma.booking.create({
    data: {
      bookingToken: 'FG-D1002',
      verificationCode: 'verify-fg-d1002-demo-token',
      farmerId: farmer2Id,
      centreId: rajahmundryApmc.id,
      slotId: rjySlot10.id,
      commodityId: paddyCommon.id,
      enteredQty: 80,
      enteredUnit: 'BAG',
      quantityQuintals: 40,
      estimatedPayoutInr: 40 * 2300,
      bookingDate: today,
      slotWindow: rjySlot10.label,
      assignedBay: 1,
      status: 'CONFIRMED',
      procurementStatus: 'NOT_STARTED',
      smsConsent: true,
    },
  });
  await prisma.slot.update({
    where: { id: rjySlot10.id },
    data: { bookedVehicles: 1, bookedQuantityQtl: 40 },
  });

  // Booking 3 at Vijayawada APMC
  await prisma.booking.create({
    data: {
      bookingToken: 'FG-D1003',
      verificationCode: 'verify-fg-d1003-demo-token',
      farmerId: farmer2Id,
      centreId: vijayawadaApmc.id,
      slotId: vjaSlot10.id,
      commodityId: blackGram.id,
      enteredQty: 25,
      enteredUnit: 'QUINTAL',
      quantityQuintals: 25,
      estimatedPayoutInr: 25 * 7400,
      bookingDate: today,
      slotWindow: vjaSlot10.label,
      assignedBay: 1,
      status: 'CONFIRMED',
      procurementStatus: 'NOT_STARTED',
      smsConsent: true,
    },
  });
  await prisma.slot.update({
    where: { id: vjaSlot10.id },
    data: { bookedVehicles: 1, bookedQuantityQtl: 25 },
  });

  // Booking 4 at Tirupati APMC
  await prisma.booking.create({
    data: {
      bookingToken: 'FG-D1004',
      verificationCode: 'verify-fg-d1004-demo-token',
      farmerId: farmer3Id,
      centreId: tirupatiApmc.id,
      slotId: tptSlot12.id,
      commodityId: maize.id,
      enteredQty: 5.5,
      enteredUnit: 'TONNE',
      quantityQuintals: 55,
      estimatedPayoutInr: 55 * 2225,
      bookingDate: today,
      slotWindow: tptSlot12.label,
      assignedBay: 1,
      status: 'CONFIRMED',
      procurementStatus: 'NOT_STARTED',
      smsConsent: true,
    },
  });
  await prisma.slot.update({
    where: { id: tptSlot12.id },
    data: { bookedVehicles: 1, bookedQuantityQtl: 55 },
  });

  // Completed historical booking for Demo Farmer with full 5-stage weighbridge & demo DBT transaction
  const completedBooking = await prisma.booking.create({
    data: {
      bookingToken: 'FG-D0988',
      verificationCode: 'verify-fg-d0988-demo-token',
      farmerId: demoFarmerId,
      centreId: rajahmundryApmc.id,
      slotId: rjySlot08Yesterday.id,
      commodityId: paddyA.id,
      enteredQty: 40,
      enteredUnit: 'QUINTAL',
      quantityQuintals: 40,
      estimatedPayoutInr: 40 * 2320,
      bookingDate: yesterday,
      slotWindow: rjySlot08Yesterday.label,
      assignedBay: 1,
      status: 'COMPLETED',
      procurementStatus: 'COMPLETED',
      smsConsent: true,
    },
  });

  const wbRecord = await prisma.weighbridgeRecord.create({
    data: {
      bookingId: completedBooking.id,
      centreId: rajahmundryApmc.id,
      operatorId: demoOperatorId,
      stage: 5,
      arrivedAt: new Date(Date.now() - 28 * 3600 * 1000),
      vehicleVerified: true,
      grossWeightKg: 6420,
      grossWeighedAt: new Date(Date.now() - 27.5 * 3600 * 1000),
      moisturePct: 15.8,
      foreignMatterPct: 0.6,
      qualityGrade: 'FAQ',
      deductionPct: 0,
      qualityNotes: 'Meets FAQ standards (moisture 15.8% <= 17%)',
      qualityCheckedAt: new Date(Date.now() - 27 * 3600 * 1000),
      tareWeightKg: 2470,
      tareWeighedAt: new Date(Date.now() - 26.5 * 3600 * 1000),
      netWeightKg: 3950,
      netQuantityQuintals: 39.5,
      payableQuantityQuintals: 39.5,
      finalPayableInr: 39.5 * 2320,
      receiptNumber: 'FG-RCP-DEMO-0988',
      completedAt: new Date(Date.now() - 26 * 3600 * 1000),
    },
  });

  await prisma.procurementTransaction.create({
    data: {
      bookingId: completedBooking.id,
      weighbridgeRecordId: wbRecord.id,
      farmerId: demoFarmerId,
      centreId: rajahmundryApmc.id,
      commodityId: paddyA.id,
      netQuantityQuintals: 39.5,
      mspPerQuintal: 2320,
      estimatedAmountInr: 40 * 2320,
      finalPayableInr: 39.5 * 2320,
      settlementReference: 'DBT-DEMO-8F4A2C',
      settlementStatus: 'SETTLED_DEMO',
      settledAt: new Date(Date.now() - 25 * 3600 * 1000),
      isDemoSimulation: true,
    },
  });

  // 7. Seed Localized Notifications
  await prisma.notification.createMany({
    data: [
      {
        farmerId: demoFarmerId,
        bookingId: activeBooking.id,
        eventType: 'BOOKING_CONFIRMED',
        messageEn: `FarmGain: Your procurement slot is confirmed. Token: FG-D1001. Centre: Rajahmundry APMC Yard. Crop: Paddy Grade A. Qty: 60 Qtl. Date: ${today}. Time: 2 PM–4 PM. Bay: 2.`,
        messageTe: `FarmGain: మీ కొనుగోలు స్లాట్ నిర్ధారించబడింది. టోకెన్: FG-D1001. కేంద్రం: రాజమండ్రి APMC యార్డ్. పంట: వరి గ్రేడ్ A. పరిమాణం: 60 క్వింటాళ్ళు. తేదీ: ${today}. సమయం: 2 PM–4 PM.`,
        messageHi: `FarmGain: आपका खरीद स्लॉट कन्फर्म हो गया है। टोकन: FG-D1001. केंद्र: राजमुंदरी APMC यार्ड. फसल: धान ग्रेड A. मात्रा: 60 क्विंटल. तारीख: ${today}. समय: 2 PM–4 PM.`,
        localizedMessage: `FarmGain: Your procurement slot is confirmed. Token: FG-D1001. Centre: Rajahmundry APMC Yard. Crop: Paddy Grade A. Qty: 60 Qtl. Date: ${today}. Time: 2 PM–4 PM. Bay: 2.`,
        preferredLanguage: 'en-IN',
        channel: 'SMS',
        provider: 'DEMO',
        providerMessageId: 'demo-sms-seed-001',
        deliveryStatus: 'SIMULATED',
        isRead: true,
      },
      {
        farmerId: demoFarmerId,
        bookingId: activeBooking.id,
        eventType: 'SLOT_PREPONEMENT',
        messageEn: `FarmGain: Earlier slot available for Token FG-D1001 at Rajahmundry APMC Yard (${today}). Current: 2 PM–4 PM -> Proposed: 10 AM–12 PM. Please open FarmGain to Accept or Decline.`,
        messageTe: `FarmGain: టోకెన్ FG-D1001 (రాజమండ్రి APMC యార్డ్, ${today}) కోసం ముందు స్లాట్ అందుబాటులో ఉంది. ప్రస్తుత: 2 PM–4 PM -> ప్రతిపాదిత: 10 AM–12 PM. FarmGain లో అంగీకరించండి లేదా తిరస్కరించండి.`,
        messageHi: `FarmGain: टोकन FG-D1001 (राजमुंदरी APMC यार्ड, ${today}) के लिए पहले का स्लॉट उपलब्ध है। वर्तमान: 2 PM–4 PM -> प्रस्तावित: 10 AM–12 PM. कृपया FarmGain में स्वीकार या अस्वीकार करें।`,
        localizedMessage: `FarmGain: Earlier slot available for Token FG-D1001 at Rajahmundry APMC Yard (${today}). Current: 2 PM–4 PM -> Proposed: 10 AM–12 PM. Please open FarmGain to Accept or Decline.`,
        preferredLanguage: 'en-IN',
        channel: 'SMS',
        provider: 'DEMO',
        providerMessageId: 'demo-sms-seed-002',
        deliveryStatus: 'SIMULATED',
        isRead: false,
      },
      {
        farmerId: demoFarmerId,
        bookingId: completedBooking.id,
        eventType: 'PROCUREMENT_COMPLETED',
        messageEn: `FarmGain [FG-D0988]: Procurement completed! Net qty: 39.5 Qtl. Demo DBT Settlement: Rs.91,640 (Ref: DBT-DEMO-8F4A2C).`,
        messageTe: `FarmGain [FG-D0988]: కొనుగోలు పూర్తయింది! నికర పరిమాణం: 39.5 క్వింటాళ్ళు. డెమో DBT చెల్లింపు: రూ.91,640.`,
        messageHi: `FarmGain [FG-D0988]: खरीद पूर्ण हुई! शुद्ध मात्रा: 39.5 क्विंटल. डेमो DBT भुगतान: रु.91,640.`,
        localizedMessage: `FarmGain [FG-D0988]: Procurement completed! Net qty: 39.5 Qtl. Demo DBT Settlement: Rs.91,640 (Ref: DBT-DEMO-8F4A2C).`,
        preferredLanguage: 'en-IN',
        channel: 'SMS',
        provider: 'DEMO',
        providerMessageId: 'demo-sms-seed-003',
        deliveryStatus: 'SIMULATED',
        isRead: true,
      },
      {
        farmerId: farmer2Id,
        bookingId: booking2.id,
        eventType: 'BOOKING_CONFIRMED',
        messageEn: `FarmGain: Booking confirmed. Token: FG-D1002 at Rajahmundry APMC Yard.`,
        messageTe: `FarmGain: మీ కొనుగోలు స్లాట్ నిర్ధారించబడింది. టోకెన్: FG-D1002. కేంద్రం: రాజమండ్రి APMC యార్డ్.`,
        messageHi: `FarmGain: आपका खरीद स्लॉट कन्फर्म हो गया है। टोकन: FG-D1002.`,
        localizedMessage: `FarmGain: మీ కొనుగోలు స్లాట్ నిర్ధారించబడింది. టోకెన్: FG-D1002. కేంద్రం: రాజమండ్రి APMC యార్డ్.`,
        preferredLanguage: 'te-IN',
        channel: 'SMS',
        provider: 'DEMO',
        providerMessageId: 'demo-sms-seed-004',
        deliveryStatus: 'SIMULATED',
        isRead: false,
      },
    ],
  });

  // 8. Seed initial AuditLog entries
  await prisma.auditLog.create({
    data: {
      actorUserId: demoAdminUser.id,
      actorRole: 'ADMIN',
      action: 'SYSTEM_SEED_COMPLETED',
      entityType: 'System',
      entityId: 'farmgain-demo',
      detailsJson: JSON.stringify({
        centres: 6,
        commodities: 4,
        demoFarmers: 3,
        demoOperators: 2,
      }),
    },
  });

  console.log('FarmGain database seeded successfully!');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
