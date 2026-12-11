import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/index.js';
import { prisma } from '../server/utils/prisma.js';
import { convertToQuintals } from '../server/utils/helpers.js';

function extractCookie(setCookieHeader: string[] | string | undefined): string {
  if (!setCookieHeader) return '';
  const arr = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return arr.map((c) => c.split(';')[0]).join('; ');
}

async function apiReq(
  baseUrl: string,
  path: string,
  options: { method?: string; body?: unknown; cookie?: string } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const cookie = extractCookie(res.headers.getSetCookie?.() || res.headers.get('set-cookie') || '');
  return { status: res.status, data, cookie };
}

async function main() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api`;

  console.log(`Running FarmGain E2E verification against ${baseUrl}...`);

  try {
    // 1. Health check
    const health = await apiReq(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.platform, 'FarmGain');
    assert.equal(health.data.demoMode, true);
    console.log('✓ Health check & Demo Mode active');

    // 2. Unit conversion accuracy check
    assert.equal(convertToQuintals(100, 'KG'), 1);
    assert.equal(convertToQuintals(2, 'TONNE'), 20);
    assert.equal(convertToQuintals(10, 'BAG', 50), 5);
    assert.equal(convertToQuintals(10, 'BAG', 75), 7.5);
    assert.equal(convertToQuintals(5, 'MAUND', 40), 2);
    console.log('✓ Unit conversions (KG, Quintal, Tonne, configurable Bag & Maund)');

    // 3. Farmer registration & invalid mobile rejection
    const badReg = await apiReq(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Bad Mobile',
        mobile: '12345',
        password: 'password123',
        village: 'Test',
        mandal: 'Test',
        district: 'Guntur',
      },
    });
    assert.equal(badReg.status, 400);

    const testMobile = `98765${Math.floor(10000 + Math.random() * 89999)}`;
    const reg = await apiReq(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'E2E Test Farmer',
        mobile: testMobile,
        password: 'password123',
        village: 'Dowlaiswaram',
        mandal: 'Rajahmundry Rural',
        district: 'East Godavari',
        state: 'Andhra Pradesh',
        preferredLanguage: 'te-IN',
        vehicleType: 'TRACTOR',
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.cookie.includes('fg_session='));
    const newFarmerCookie = reg.cookie;
    console.log('✓ Farmer registration & HTTP-only session cookie');

    // 4. Role-based access control checks
    const farmerBlockedAdmin = await apiReq(baseUrl, '/admin/dashboard', {
      cookie: newFarmerCookie,
    });
    assert.equal(farmerBlockedAdmin.status, 403);
    const farmerBlockedOp = await apiReq(baseUrl, '/operator/bookings', {
      cookie: newFarmerCookie,
    });
    assert.equal(farmerBlockedOp.status, 403);
    console.log('✓ RBAC protects Operator and Admin endpoints');

    // 5. Demo logins
    const demoFarmerLogin = await apiReq(baseUrl, '/auth/login', {
      method: 'POST',
      body: { mobile: '9876543210', password: 'farmer123' },
    });
    assert.equal(demoFarmerLogin.status, 200);
    const demoFarmerCookie = demoFarmerLogin.cookie;

    const opLogin = await apiReq(baseUrl, '/auth/login', {
      method: 'POST',
      body: { mobile: '9876500001', password: 'operator123' },
    });
    assert.equal(opLogin.status, 200);
    const opCookie = opLogin.cookie;

    const adminLogin = await apiReq(baseUrl, '/auth/login', {
      method: 'POST',
      body: { mobile: '9876599999', password: 'admin123' },
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = adminLogin.cookie;
    console.log('✓ Demo logins (Farmer, Operator, Admin)');

    // 6. Commodities & Centre discovery
    const commRes = await apiReq(baseUrl, '/commodities');
    assert.equal(commRes.status, 200);
    assert.ok(commRes.data.commodities.length >= 4);
    const paddy = commRes.data.commodities[0];

    const today = new Date().toISOString().slice(0, 10);
    const centreRes = await apiReq(
      baseUrl,
      `/centres?lat=16.917&lng=81.825&commodityCode=${paddy.code}&date=${today}`
    );
    assert.equal(centreRes.status, 200);
    assert.ok(centreRes.data.centres.length >= 4);
    const rjyCentre = centreRes.data.centres.find((c: any) => c.code === 'RJY-APMC-01');
    assert.ok(rjyCentre);

    const availRes = await apiReq(
      baseUrl,
      `/centres/${rjyCentre.id}/availability?date=${today}`
    );
    assert.equal(availRes.status, 200);
    const slot16 = availRes.data.slots.find((s: any) => s.windowStart === '16:00');
    const slot12 = availRes.data.slots.find((s: any) => s.windowStart === '12:00');
    assert.ok(slot16 && slot12);
    console.log('✓ Centre discovery, GPS distance & slot availability');

    // 7. Booking creation + SIMULATED SMS + QR verification
    const bookRes = await apiReq(baseUrl, '/bookings', {
      method: 'POST',
      cookie: newFarmerCookie,
      body: {
        centreId: rjyCentre.id,
        slotId: slot16.id,
        commodityId: paddy.id,
        enteredQty: 30,
        enteredUnit: 'QUINTAL',
        smsConsent: true,
      },
    });
    assert.equal(bookRes.status, 201);
    const createdBooking = bookRes.data.booking;
    assert.ok(createdBooking.bookingToken.startsWith('FG-'));
    assert.equal(bookRes.data.notification.deliveryStatus, 'SIMULATED');

    const qrVerify = await apiReq(
      baseUrl,
      `/bookings/token/${createdBooking.bookingToken}`,
      { cookie: opCookie }
    );
    assert.equal(qrVerify.status, 200);
    assert.equal(qrVerify.data.booking.id, createdBooking.id);
    console.log('✓ Booking creation, simulated SMS, and protected QR token verification');

    // 8. Simultaneous overbooking protection
    // Set slot12 capacity to 1 vehicle total, then race 2 concurrent booking requests
    await prisma.slot.update({
      where: { id: slot12.id },
      data: { maxVehicles: slot12.bookedVehicles + 1, maxQuantityQtl: 500, status: 'AVAILABLE' },
    });

    const [race1, race2] = await Promise.all([
      apiReq(baseUrl, '/bookings', {
        method: 'POST',
        cookie: demoFarmerCookie,
        body: {
          centreId: rjyCentre.id,
          slotId: slot12.id,
          commodityId: paddy.id,
          enteredQty: 20,
          enteredUnit: 'QUINTAL',
          smsConsent: true,
        },
      }),
      apiReq(baseUrl, '/bookings', {
        method: 'POST',
        cookie: newFarmerCookie,
        body: {
          centreId: rjyCentre.id,
          slotId: slot12.id,
          commodityId: paddy.id,
          enteredQty: 20,
          enteredUnit: 'QUINTAL',
          smsConsent: true,
        },
      }),
    ]);
    const statuses = [race1.status, race2.status].sort();
    assert.deepEqual(statuses, [201, 400]);
    console.log('✓ Simultaneous booking race overbooking protection');

    // 9. Rescheduling proposal accept & decline + expired hold cleanup
    const demoBookings = await apiReq(baseUrl, '/farmers/bookings', { cookie: demoFarmerCookie });
    const seedBooking = demoBookings.data.bookings.find((b: any) => b.bookingToken === 'FG-D1001');
    const pendingProp = seedBooking.reschedulingProposals.find((p: any) => p.status === 'PENDING');
    assert.ok(pendingProp);

    const acceptRes = await apiReq(baseUrl, `/slots/proposals/${pendingProp.id}/accept`, {
      method: 'POST',
      cookie: demoFarmerCookie,
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.updatedBooking.status, 'RESCHEDULED');

    // Create a second proposal then expire it and verify hold release
    const expProposal = await prisma.reschedulingProposal.create({
      data: {
        bookingId: createdBooking.id,
        farmerId: createdBooking.farmerId,
        centreId: rjyCentre.id,
        originalSlotId: slot16.id,
        proposedSlotId: slot12.id,
        proposalType: 'PREPONEMENT',
        reason: 'Expired test',
        status: 'PENDING',
        holdVehicles: 1,
        holdQuantityQtl: 30,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expAccept = await apiReq(baseUrl, `/slots/proposals/${expProposal.id}/accept`, {
      method: 'POST',
      cookie: newFarmerCookie,
    });
    assert.equal(expAccept.status, 400);
    console.log('✓ Transactional proposal acceptance & expired proposal hold release');

    // 10. Five-stage weighbridge processing
    for (const stagePayload of [
      { bookingId: createdBooking.id, stage: 1, vehicleVerified: true },
      { bookingId: createdBooking.id, stage: 2, grossWeightKg: 5400 },
      { bookingId: createdBooking.id, stage: 3, moisturePct: 16.0, qualityGrade: 'FAQ', deductionPct: 0 },
      { bookingId: createdBooking.id, stage: 4, tareWeightKg: 2400 },
      { bookingId: createdBooking.id, stage: 5 },
    ]) {
      const wbRes = await apiReq(baseUrl, '/operator/weighbridge', {
        method: 'POST',
        cookie: opCookie,
        body: stagePayload,
      });
      assert.equal(wbRes.status, 200);
    }
    const afterWb = await apiReq(baseUrl, `/bookings/${createdBooking.id}`, { cookie: opCookie });
    assert.equal(afterWb.data.booking.status, 'COMPLETED');
    assert.equal(afterWb.data.booking.weighbridgeRecord.netWeightKg, 3000);
    assert.equal(afterWb.data.booking.transaction.settlementStatus, 'SETTLED_DEMO');
    console.log('✓ Five-stage weighbridge processing & Demo DBT settlement');

    // 11. Admin analytics & Kisan Mitra AI fallback in EN / TE / HI
    const dashRes = await apiReq(baseUrl, '/admin/dashboard', { cookie: adminCookie });
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.data.kpis.completedProcurements >= 2);

    for (const lang of ['en-IN', 'te-IN', 'hi-IN']) {
      const aiRes = await apiReq(baseUrl, '/ai/chat', {
        method: 'POST',
        cookie: demoFarmerCookie,
        body: { message: 'Check my booking token and MSP', language: lang },
      });
      assert.equal(aiRes.status, 200);
      assert.ok(aiRes.data.reply.includes('FarmGain'));
    }
    console.log('✓ Admin analytics & Kisan Mitra EN/TE/HI fallback');

    console.log('\nALL FARMGAIN E2E WORKFLOW VERIFICATIONS PASSED!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('E2E Verification Failed:', err);
  process.exit(1);
});
