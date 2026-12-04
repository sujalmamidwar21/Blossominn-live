import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRANCH_ROOM_CAPACITIES,
  DEFAULT_COUPON_CODE,
  DEFAULT_COUPON_DISCOUNT_PERCENT,
  aggregateDailyReport,
  buildPaymentIdempotencyKey,
  buildRoomLockId,
  calculateBookingQuote,
  calculateFinancialSummary,
  calculatePaymentBreakdown,
  computeStayWindow,
  doTimeRangesOverlap,
  hasRoomLockCollision,
  isPgBedAvailableForWindow,
  isRoomAvailableForWindow,
  sanitizeAadhaar,
  toShortCustomerName,
} from './bookingRules';
import type { Booking, PricingRule } from '../types/lodge';

const dhankawadiPricing: PricingRule[] = [
  {
    id: 'p1',
    branch_id: 'b1',
    category: 'standard_full_day',
    label: 'Full Day',
    amount: 1200,
    is_enabled: true,
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'p2',
    branch_id: 'b1',
    category: 'standard_three_hour',
    label: 'Three Hour',
    amount: 650,
    is_enabled: true,
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'p3',
    branch_id: 'b1',
    category: 'extra_bed',
    label: 'Extra Bed',
    amount: 300,
    is_enabled: true,
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'p4',
    branch_id: 'b2',
    category: 'pg_bed',
    label: 'PG Bed',
    amount: 4500,
    is_enabled: true,
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'p5',
    branch_id: 'b2',
    category: 'pg_extra_bed',
    label: 'PG Extra Bed',
    amount: 3500,
    is_enabled: true,
    updated_at: '2026-12-01T00:00:00Z',
  },
];

test('time range overlap detects colliding windows and permits back-to-back 11am-12pm turnover', () => {
  assert.equal(
    doTimeRangesOverlap(
      '2026-12-10T12:00:00.000Z',
      '2026-12-11T11:00:00.000Z',
      '2026-12-10T14:00:00.000Z',
      '2026-12-10T17:00:00.000Z'
    ),
    true
  );

  // Back-to-back checkout at 11:00 AM and next check-in at 12:00 PM must NOT overlap
  assert.equal(
    doTimeRangesOverlap(
      '2026-12-10T12:00:00.000Z',
      '2026-12-11T11:00:00.000Z',
      '2026-12-11T12:00:00.000Z',
      '2026-12-12T11:00:00.000Z'
    ),
    false
  );
});

test('three-hour booking computes exact 3h window and full-day enforces 12pm to 11am', () => {
  const threeHr = computeStayWindow({
    bookingType: 'three_hour',
    checkInDate: '2026-12-15',
    checkInTime: '14:00',
  });
  const diffHours =
    (new Date(threeHr.checkOutAt).getTime() - new Date(threeHr.checkInAt).getTime()) /
    (1000 * 60 * 60);
  assert.equal(diffHours, 3);

  const fullDay = computeStayWindow({
    bookingType: 'full_day',
    checkInDate: '2026-12-15',
    checkOutDate: '2026-12-17',
  });
  assert.equal(fullDay.nightsOrUnits, 2);
});

test('booking quote always applies 10% coupon discount across full day, 3-hour, and PG stays', () => {
  const full = calculateBookingQuote({
    bookingType: 'full_day',
    pricingRules: dhankawadiPricing,
    nightsOrUnits: 2,
    extraBedsCount: 1,
  });
  assert.equal(full.subtotalAmount, 3000);
  assert.equal(full.couponCode, DEFAULT_COUPON_CODE);
  assert.equal(full.discountPercent, DEFAULT_COUPON_DISCOUNT_PERCENT);
  assert.equal(full.discountAmount, 300);
  assert.equal(full.totalAmount, 2700);

  const shortStay = calculateBookingQuote({
    bookingType: 'three_hour',
    pricingRules: dhankawadiPricing,
    nightsOrUnits: 1,
    extraBedsCount: 0,
  });
  assert.equal(shortStay.subtotalAmount, 650);
  assert.equal(shortStay.discountAmount, 65);
  assert.equal(shortStay.totalAmount, 585);

  const pg = calculateBookingQuote({
    bookingType: 'pg',
    pricingRules: dhankawadiPricing,
    nightsOrUnits: 30,
    selectedBedsCount: 2,
    extraBedsCount: 1,
  });
  assert.equal(pg.subtotalAmount, 12500);
  assert.equal(pg.discountAmount, 1250);
  assert.equal(pg.totalAmount, 11250);
});

test('payment breakdown calculates payable-now and remaining amount for full, partial, and pay-at-hotel options', () => {
  const fullPay = calculatePaymentBreakdown({
    totalAmount: 2700,
    paymentPlan: 'full',
  });
  assert.equal(fullPay.payableNow, 2700);
  assert.equal(fullPay.remainingAmount, 0);
  assert.equal(fullPay.paymentStatus, 'paid');

  const partialPay = calculatePaymentBreakdown({
    totalAmount: 2700,
    paymentPlan: 'partial',
    customAdvance: 1000,
  });
  assert.equal(partialPay.payableNow, 1000);
  assert.equal(partialPay.remainingAmount, 1700);
  assert.equal(partialPay.paymentStatus, 'partially_paid');

  const payAtHotel = calculatePaymentBreakdown({
    totalAmount: 2700,
    paymentPlan: 'pay_at_hotel',
    customAdvance: 500,
  });
  assert.equal(payAtHotel.payableNow, 0);
  assert.equal(payAtHotel.remainingAmount, 2700);
  assert.equal(payAtHotel.paymentStatus, 'pending');
});

test('room and PG bed availability blocks overlapping confirmed bookings and allows cancelled ones', () => {
  const bookings: Booking[] = [
    {
      id: 'bk1',
      booking_code: 'BLI-DHA-20261203-0001',
      branch_id: 'b1',
      customer_id: 'c1',
      booking_type: 'full_day',
      room_id: 'r101',
      check_in_at: '2026-12-10T12:00:00Z',
      check_out_at: '2026-12-11T11:00:00Z',
      guests_count: 2,
      rooms_count: 1,
      extra_beds_count: 0,
      unit_price: 1200,
      extra_bed_unit_price: 0,
      total_amount: 1200,
      paid_amount: 1200,
      remaining_amount: 0,
      payment_method: 'upi',
      payment_status: 'paid',
      status: 'confirmed',
      check_in_status: 'not_checked_in',
      check_out_status: 'not_checked_out',
      source: 'online',
      created_at: '2026-12-03T00:00:00Z',
    },
    {
      id: 'bk2',
      booking_code: 'BLI-NAH-20261203-0002',
      branch_id: 'b2',
      customer_id: 'c2',
      booking_type: 'pg',
      pg_room_id: 'pg1',
      pg_bed_ids: ['bed-a'],
      check_in_at: '2026-12-01T12:00:00Z',
      check_out_at: '2026-12-31T11:00:00Z',
      guests_count: 1,
      rooms_count: 1,
      extra_beds_count: 0,
      unit_price: 4500,
      extra_bed_unit_price: 0,
      total_amount: 4500,
      paid_amount: 4500,
      remaining_amount: 0,
      payment_method: 'cash',
      payment_status: 'paid',
      status: 'cancelled',
      check_in_status: 'not_checked_in',
      check_out_status: 'not_checked_out',
      source: 'staff_desk',
      created_at: '2026-12-01T00:00:00Z',
    },
  ];

  assert.equal(
    isRoomAvailableForWindow('r101', '2026-12-10T15:00:00Z', '2026-12-10T18:00:00Z', bookings),
    false
  );
  assert.equal(
    isRoomAvailableForWindow('r101', '2026-12-11T12:00:00Z', '2026-12-12T11:00:00Z', bookings),
    true
  );
  // Cancelled PG bed booking must free up the bed
  assert.equal(
    isPgBedAvailableForWindow('bed-a', '2026-12-10T12:00:00Z', '2026-12-20T11:00:00Z', bookings),
    true
  );
});

test('Aadhaar masking never exposes full number and short name formats properly', () => {
  const masked = sanitizeAadhaar('1234 5678 9012');
  assert.equal(masked.last4, '9012');
  assert.equal(masked.masked, 'XXXX-XXXX-9012');
  assert.throws(() => sanitizeAadhaar('12345'));
  assert.equal(toShortCustomerName('Rohan Sanjay Kulkarni'), 'Rohan K.');
});

test('financial summary excludes cancelled bookings and computes net profit accurately', () => {
  const summary = calculateFinancialSummary({
    bookings: [
      {
        id: 'b1',
        booking_code: 'BLI-1',
        branch_id: 'br1',
        customer_id: 'c1',
        booking_type: 'full_day',
        check_in_at: '2026-12-01T12:00:00Z',
        check_out_at: '2026-12-02T11:00:00Z',
        guests_count: 2,
        rooms_count: 1,
        extra_beds_count: 0,
        unit_price: 1200,
        extra_bed_unit_price: 0,
        total_amount: 1200,
        paid_amount: 1000,
        remaining_amount: 200,
        payment_method: 'upi',
        payment_status: 'partially_paid',
        status: 'confirmed',
        check_in_status: 'not_checked_in',
        check_out_status: 'not_checked_out',
        source: 'online',
        created_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 'b2',
        booking_code: 'BLI-2',
        branch_id: 'br1',
        customer_id: 'c2',
        booking_type: 'full_day',
        check_in_at: '2026-12-01T12:00:00Z',
        check_out_at: '2026-12-02T11:00:00Z',
        guests_count: 2,
        rooms_count: 1,
        extra_beds_count: 0,
        unit_price: 1200,
        extra_bed_unit_price: 0,
        total_amount: 1200,
        paid_amount: 1200,
        remaining_amount: 0,
        payment_method: 'cash',
        payment_status: 'paid',
        status: 'cancelled',
        check_in_status: 'not_checked_in',
        check_out_status: 'not_checked_out',
        source: 'online',
        created_at: '2026-12-01T10:00:00Z',
      },
    ],
    payments: [
      {
        id: 'p1',
        booking_id: 'b1',
        branch_id: 'br1',
        amount: 1000,
        method: 'upi',
        status: 'partially_paid',
        is_verified: true,
        paid_at: '2026-12-01T10:05:00Z',
      },
      {
        id: 'p2',
        booking_id: 'b2',
        branch_id: 'br1',
        amount: 1200,
        method: 'cash',
        status: 'paid',
        is_verified: true,
        paid_at: '2026-12-01T10:05:00Z',
      },
    ],
    refunds: [],
    expenses: [
      {
        id: 'e1',
        branch_id: 'br1',
        category: 'Electricity',
        description: 'MSEB Bill',
        amount: 350,
        expense_date: '2026-12-01',
        payment_method: 'upi',
        created_at: '2026-12-01T12:00:00Z',
      },
    ],
  });

  assert.equal(summary.recognizedRevenue, 1000);
  assert.equal(summary.outstandingAmount, 200);
  assert.equal(summary.totalExpenses, 350);
  assert.equal(summary.netOperatingProfit, 650);
});

test('branch room capacities match Dhankawadi 16 and Nahre/Nare 18, and lock keys prevent duplicate bookings and payments', () => {
  assert.equal(BRANCH_ROOM_CAPACITIES.dhankawadi, 16);
  assert.equal(BRANCH_ROOM_CAPACITIES.nahre, 18);

  const lockId = buildRoomLockId({
    roomId: 'room-dkw-101',
    checkInAt: '2026-12-10T12:00:00Z',
    checkOutAt: '2026-12-11T11:00:00Z',
  });
  assert.match(lockId, /^[a-zA-Z0-9_-]+$/);

  const locks = [
    {
      room_id: 'room-dkw-101',
      check_in_at: '2026-12-10T12:00:00Z',
      check_out_at: '2026-12-11T11:00:00Z',
      status: 'confirmed',
    },
    {
      room_id: 'room-dkw-102',
      check_in_at: '2026-12-10T12:00:00Z',
      check_out_at: '2026-12-11T11:00:00Z',
      status: 'released',
    },
  ];
  assert.equal(
    hasRoomLockCollision('room-dkw-101', '2026-12-10T14:00:00Z', '2026-12-10T17:00:00Z', locks),
    true
  );
  assert.equal(
    hasRoomLockCollision('room-dkw-102', '2026-12-10T14:00:00Z', '2026-12-10T17:00:00Z', locks),
    false
  );

  const keyA = buildPaymentIdempotencyKey({
    bookingId: 'bk-1',
    method: 'upi',
    amount: 1200,
    referenceNo: 'UTR998877',
  });
  const keyB = buildPaymentIdempotencyKey({
    bookingId: 'bk-1',
    method: 'upi',
    amount: 1200,
    referenceNo: 'UTR998877',
  });
  assert.equal(keyA, keyB);
});

test('daily_reports aggregation separates Cash, UPI, OYO Pay, and Other totals per branch', () => {
  const report = aggregateDailyReport({
    branchId: 'branch-nahre',
    branchName: 'Blossom Inn Lodge & PG — Nahre',
    reportDate: '2026-12-03',
    bookings: [
      {
        id: 'bk1',
        booking_code: 'BLI-1',
        branch_id: 'branch-nahre',
        customer_id: 'c1',
        booking_type: 'full_day',
        check_in_at: '2026-12-03T12:00:00Z',
        check_out_at: '2026-12-04T11:00:00Z',
        guests_count: 2,
        rooms_count: 1,
        extra_beds_count: 0,
        unit_price: 800,
        extra_bed_unit_price: 0,
        total_amount: 800,
        paid_amount: 800,
        remaining_amount: 0,
        payment_method: 'cash',
        payment_status: 'paid',
        status: 'checked_in',
        check_in_status: 'checked_in',
        check_out_status: 'not_checked_out',
        source: 'staff_desk',
        created_at: '2026-12-03T09:00:00Z',
      },
    ],
    checkins: [{ branch_id: 'branch-nahre', created_at: '2026-12-03T12:05:00Z' }],
    checkouts: [],
    payments: [
      {
        id: 'p1',
        booking_id: 'bk1',
        branch_id: 'branch-nahre',
        amount: 500,
        method: 'cash',
        status: 'partially_paid',
        is_verified: true,
        paid_at: '2026-12-03T09:05:00Z',
      },
      {
        id: 'p2',
        booking_id: 'bk1',
        branch_id: 'branch-nahre',
        amount: 300,
        method: 'oyo',
        status: 'paid',
        is_verified: true,
        paid_at: '2026-12-03T12:05:00Z',
      },
    ],
    expenses: [
      {
        id: 'e1',
        branch_id: 'branch-nahre',
        category: 'Cleaning',
        description: 'Housekeeping supplies',
        amount: 200,
        expense_date: '2026-12-03',
        payment_method: 'cash',
        created_at: '2026-12-03T13:00:00Z',
      },
    ],
  });

  assert.equal(report.total_bookings, 1);
  assert.equal(report.total_checkins, 1);
  assert.equal(report.cash_total, 500);
  assert.equal(report.oyo_total, 300);
  assert.equal(report.upi_total, 0);
  assert.equal(report.total_collected, 800);
  assert.equal(report.total_expenses, 200);
  assert.equal(report.net_profit, 600);
});

