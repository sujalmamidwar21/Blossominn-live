import type {
  Booking,
  BookingType,
  ExpenseRecord,
  PaymentRecord,
  PricingRule,
  RefundRecord,
} from '../types/lodge';

export const ACTIVE_BOOKING_STATUSES = new Set([
  'reserved',
  'confirmed',
  'checked_in',
]);

/**
 * Checks whether two half-open intervals [startA, endA) and [startB, endB) overlap.
 * Mirrors PostgreSQL tstzrange(..., '[)') && tstzrange(..., '[)') semantics.
 */
export function doTimeRangesOverlap(
  startA: string | Date,
  endA: string | Date,
  startB: string | Date,
  endB: string | Date
): boolean {
  const a0 = new Date(startA).getTime();
  const a1 = new Date(endA).getTime();
  const b0 = new Date(startB).getTime();
  const b1 = new Date(endB).getTime();
  if (Number.isNaN(a0) || Number.isNaN(a1) || Number.isNaN(b0) || Number.isNaN(b1)) {
    return false;
  }
  return a0 < b1 && b0 < a1;
}

/**
 * Computes exact check-in and check-out ISO timestamps based on Blossom Inn booking rules:
 * - full_day: 12:00 PM check-in on checkInDate -> 11:00 AM on checkOutDate (min 1 night)
 * - three_hour: exact 3 hours from checkInDate + checkInTime
 * - pg: 12:00 PM check-in -> 11:00 AM checkOutDate (or +30 days if omitted)
 */
export function computeStayWindow(params: {
  bookingType: BookingType;
  checkInDate: string; // YYYY-MM-DD
  checkInTime?: string; // HH:mm
  checkOutDate?: string; // YYYY-MM-DD
}): { checkInAt: string; checkOutAt: string; nightsOrUnits: number } {
  const { bookingType, checkInDate, checkInTime = '12:00', checkOutDate } = params;
  if (!checkInDate) {
    throw new Error('Check-in date is required');
  }

  if (bookingType === 'three_hour') {
    const start = new Date(`${checkInDate}T${checkInTime}:00`);
    if (Number.isNaN(start.getTime())) {
      throw new Error('Invalid three-hour start date or time');
    }
    const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
    return {
      checkInAt: start.toISOString(),
      checkOutAt: end.toISOString(),
      nightsOrUnits: 1,
    };
  }

  const start = new Date(`${checkInDate}T12:00:00`);
  if (Number.isNaN(start.getTime())) {
    throw new Error('Invalid check-in date');
  }

  let end: Date;
  if (checkOutDate) {
    end = new Date(`${checkOutDate}T11:00:00`);
  } else {
    const days = bookingType === 'pg' ? 30 : 1;
    end = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
    end.setHours(11, 0, 0, 0);
  }

  if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
    // Ensure at least next day 11:00 AM
    end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    end.setHours(11, 0, 0, 0);
  }

  const diffDays = Math.max(
    1,
    Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000))
  );

  return {
    checkInAt: start.toISOString(),
    checkOutAt: end.toISOString(),
    nightsOrUnits: diffDays,
  };
}

export const DEFAULT_COUPON_CODE = 'BLOSSOM10';
export const DEFAULT_COUPON_DISCOUNT_PERCENT = 10;

export type PaymentPlanOption = 'full' | 'partial' | 'pay_at_hotel';

export interface BookingQuote {
  unitPrice: number;
  extraBedUnitPrice: number;
  baseAmount: number;
  extraBedAmount: number;
  subtotalAmount: number;
  couponCode: string | null;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
}

export interface PaymentBreakdown {
  totalAmount: number;
  payableNow: number;
  remainingAmount: number;
  paymentStatus: 'pending' | 'partially_paid' | 'paid';
}

/**
 * Calculates booking quote using branch-specific Admin-configured pricing.
 * Always applies the 10% Blossom Inn coupon discount by default.
 */
export function calculateBookingQuote(params: {
  bookingType: BookingType;
  pricingRules: PricingRule[];
  nightsOrUnits: number;
  selectedBedsCount?: number;
  extraBedsCount?: number;
  pgFullRoom?: boolean;
  discountPercent?: number;
  couponCode?: string | null;
}): BookingQuote {
  const {
    bookingType,
    pricingRules,
    nightsOrUnits,
    selectedBedsCount = 1,
    extraBedsCount = 0,
    pgFullRoom = false,
    discountPercent = DEFAULT_COUPON_DISCOUNT_PERCENT,
    couponCode = DEFAULT_COUPON_CODE,
  } = params;

  const findPrice = (cat: PricingRule['category']): number => {
    const rule = pricingRules.find((r) => r.category === cat);
    return rule ? Number(rule.amount) : 0;
  };

  const safeDiscountPercent = Math.max(0, Math.min(100, Number(discountPercent) || 0));

  const finalize = (
    unitPrice: number,
    extraBedUnitPrice: number,
    baseAmount: number,
    extraBedAmount: number
  ): BookingQuote => {
    const subtotalAmount = Number((baseAmount + extraBedAmount).toFixed(2));
    const discountAmount = Number(((subtotalAmount * safeDiscountPercent) / 100).toFixed(2));
    const totalAmount = Number(Math.max(0, subtotalAmount - discountAmount).toFixed(2));
    return {
      unitPrice,
      extraBedUnitPrice,
      baseAmount: Number(baseAmount.toFixed(2)),
      extraBedAmount: Number(extraBedAmount.toFixed(2)),
      subtotalAmount,
      couponCode: safeDiscountPercent > 0 ? couponCode || DEFAULT_COUPON_CODE : null,
      discountPercent: safeDiscountPercent,
      discountAmount,
      totalAmount,
    };
  };

  if (bookingType === 'three_hour') {
    const rule = pricingRules.find((r) => r.category === 'standard_three_hour');
    if (rule && !rule.is_enabled) {
      throw new Error('Three-hour bookings are currently disabled for this branch');
    }
    const unitPrice = findPrice('standard_three_hour');
    const extraBedUnitPrice = findPrice('extra_bed');
    const baseAmount = unitPrice;
    const extraBedAmount = Math.max(0, extraBedsCount) * extraBedUnitPrice;
    return finalize(unitPrice, extraBedUnitPrice, baseAmount, extraBedAmount);
  }

  if (bookingType === 'pg') {
    const unitPrice = pgFullRoom ? findPrice('pg_room') : findPrice('pg_bed');
    const extraBedUnitPrice = findPrice('pg_extra_bed');
    const baseUnits = pgFullRoom ? 1 : Math.max(1, selectedBedsCount);
    const baseAmount = unitPrice * baseUnits;
    const extraBedAmount = Math.max(0, extraBedsCount) * extraBedUnitPrice;
    return finalize(unitPrice, extraBedUnitPrice, baseAmount, extraBedAmount);
  }

  // full_day
  const unitPrice = findPrice('standard_full_day');
  const extraBedUnitPrice = findPrice('extra_bed');
  const nights = Math.max(1, nightsOrUnits);
  const baseAmount = unitPrice * nights;
  const extraBedAmount = Math.max(0, extraBedsCount) * extraBedUnitPrice * nights;
  return finalize(unitPrice, extraBedUnitPrice, baseAmount, extraBedAmount);
}

/**
 * Computes payable-now and remaining balance based on payment option and method.
 */
export function calculatePaymentBreakdown(params: {
  totalAmount: number;
  paymentPlan: PaymentPlanOption;
  customAdvance?: number;
  isPostConfirmSettlement?: boolean;
}): PaymentBreakdown {
  const safeTotal = Number(Math.max(0, Number(params.totalAmount) || 0).toFixed(2));
  let rawPaid = 0;

  if (params.isPostConfirmSettlement || params.paymentPlan === 'pay_at_hotel') {
    rawPaid = 0;
  } else if (params.paymentPlan === 'full') {
    rawPaid = safeTotal;
  } else {
    rawPaid = Math.max(0, Math.min(safeTotal, Number(params.customAdvance) || 0));
  }

  const payableNow = Number(rawPaid.toFixed(2));
  const remainingAmount = Number(Math.max(0, safeTotal - payableNow).toFixed(2));
  const paymentStatus: PaymentBreakdown['paymentStatus'] =
    payableNow <= 0 ? 'pending' : remainingAmount <= 0.01 ? 'paid' : 'partially_paid';

  return {
    totalAmount: safeTotal,
    payableNow,
    remainingAmount,
    paymentStatus,
  };
}

export function isRoomAvailableForWindow(
  roomId: string,
  checkInAt: string,
  checkOutAt: string,
  bookings: Booking[],
  excludeBookingId?: string
): boolean {
  return !bookings.some((b) => {
    if (excludeBookingId && b.id === excludeBookingId) return false;
    if (b.room_id !== roomId) return false;
    if (!ACTIVE_BOOKING_STATUSES.has(b.status)) return false;
    return doTimeRangesOverlap(checkInAt, checkOutAt, b.check_in_at, b.check_out_at);
  });
}

export function isPgBedAvailableForWindow(
  bedId: string,
  checkInAt: string,
  checkOutAt: string,
  bookings: Booking[],
  excludeBookingId?: string
): boolean {
  return !bookings.some((b) => {
    if (excludeBookingId && b.id === excludeBookingId) return false;
    if (!ACTIVE_BOOKING_STATUSES.has(b.status)) return false;
    if (!b.pg_bed_ids?.includes(bedId)) return false;
    return doTimeRangesOverlap(checkInAt, checkOutAt, b.check_in_at, b.check_out_at);
  });
}

/**
 * Masks Aadhaar so full 12-digit numbers are never exposed in ordinary staff lists or reports.
 */
export function sanitizeAadhaar(raw?: string | null): {
  last4: string | null;
  masked: string | null;
} {
  if (!raw) return { last4: null, masked: null };
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 12) {
    throw new Error('Aadhaar number must be exactly 12 digits when provided');
  }
  const last4 = digits.slice(-4);
  return {
    last4,
    masked: `XXXX-XXXX-${last4}`,
  };
}

export function toShortCustomerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Guest';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export interface FinancialSummary {
  recognizedRevenue: number;
  totalRefunds: number;
  netCollectedRevenue: number;
  outstandingAmount: number;
  totalExpenses: number;
  netOperatingProfit: number;
  paymentBreakdown: {
    cash: number;
    upi: number;
    online: number;
    oyo: number;
    other: number;
  };
}

/**
 * Financial math per Section 19:
 * - Total Revenue = actual received booking payments (never counting cancelled or unpaid bookings)
 * - Outstanding = confirmed/checked-in/checked-out booking amounts minus payments received, adjusted for refunds
 * - Net Operating Profit = recognized net revenue minus recorded operating expenses
 */
export function calculateFinancialSummary(params: {
  bookings: Booking[];
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  expenses: ExpenseRecord[];
}): FinancialSummary {
  const { bookings, payments, refunds, expenses } = params;

  const validBookingIds = new Set(
    bookings.filter((b) => b.status !== 'cancelled' && b.status !== 'no_show').map((b) => b.id)
  );

  const validPayments = payments.filter(
    (p) =>
      validBookingIds.has(p.booking_id) &&
      (p.status === 'paid' || p.status === 'partially_paid')
  );

  const recognizedRevenue = Number(
    validPayments.reduce((sum, p) => sum + Number(p.amount), 0).toFixed(2)
  );

  const totalRefunds = Number(
    refunds
      .filter((r) => r.status === 'processed')
      .reduce((sum, r) => sum + Number(r.amount), 0)
      .toFixed(2)
  );

  const netCollectedRevenue = Number(
    Math.max(0, recognizedRevenue - totalRefunds).toFixed(2)
  );

  const activeBookingsTotal = bookings
    .filter((b) => validBookingIds.has(b.id))
    .reduce((sum, b) => sum + Number(b.total_amount), 0);

  const outstandingAmount = Number(
    Math.max(0, activeBookingsTotal - recognizedRevenue).toFixed(2)
  );

  const totalExpenses = Number(
    expenses.reduce((sum, e) => sum + Number(e.amount), 0).toFixed(2)
  );

  const netOperatingProfit = Number(
    (netCollectedRevenue - totalExpenses).toFixed(2)
  );

  const breakdown = { cash: 0, upi: 0, online: 0, oyo: 0, other: 0 };
  for (const p of validPayments) {
    breakdown[p.method] = Number((breakdown[p.method] + Number(p.amount)).toFixed(2));
  }

  return {
    recognizedRevenue,
    totalRefunds,
    netCollectedRevenue,
    outstandingAmount,
    totalExpenses,
    netOperatingProfit,
    paymentBreakdown: breakdown,
  };
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const DEFAULT_BRANCH_IDS = {
  dhankawadi: 'branch-dhankawadi',
  nahre: 'branch-nahre',
} as const;

export const BRANCH_ROOM_CAPACITIES = {
  dhankawadi: 16,
  nahre: 18,
} as const;

export function sanitizeFirestoreId(raw: string, fallback = 'doc'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function clampString(raw: string | null | undefined, maxLen: number): string {
  if (!raw) return '';
  return raw.trim().slice(0, maxLen);
}

export function buildRoomLockId(params: {
  roomId: string;
  checkInAt: string;
  checkOutAt: string;
}): string {
  const startKey = params.checkInAt.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
  const endKey = params.checkOutAt.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
  return sanitizeFirestoreId(`lock_${params.roomId}_${startKey}_${endKey}`);
}

export function hasRoomLockCollision(
  roomId: string,
  checkInAt: string,
  checkOutAt: string,
  locks: Array<{ room_id: string; check_in_at: string; check_out_at: string; status: string }>,
  excludeBookingId?: string,
  bookingIdsByLock?: Array<{ booking_id?: string }>
): boolean {
  return locks.some((lock, idx) => {
    if (excludeBookingId && bookingIdsByLock?.[idx]?.booking_id === excludeBookingId) {
      return false;
    }
    if (lock.room_id !== roomId) return false;
    if (lock.status === 'released') return false;
    return doTimeRangesOverlap(checkInAt, checkOutAt, lock.check_in_at, lock.check_out_at);
  });
}

export function buildPaymentIdempotencyKey(params: {
  bookingId: string;
  method: string;
  amount: number;
  referenceNo?: string | null;
  submissionSalt?: string;
}): string {
  const refPart = params.referenceNo?.trim()
    ? params.referenceNo.trim()
    : params.submissionSalt || 'desk';
  const amtPart = Math.round(Number(params.amount) * 100);
  return sanitizeFirestoreId(
    `paylock_${params.bookingId}_${params.method}_${amtPart}_${refPart}`
  );
}

export function aggregateDailyReport(params: {
  branchId: string;
  branchName: string;
  reportDate: string; // YYYY-MM-DD
  bookings: Booking[];
  checkins: Array<{ branch_id: string; created_at: string }>;
  checkouts: Array<{ branch_id: string; created_at: string }>;
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
}) {
  const { branchId, branchName, reportDate, bookings, checkins, checkouts, payments, expenses } =
    params;

  const dayBookings = bookings.filter(
    (b) => b.branch_id === branchId && b.created_at.slice(0, 10) === reportDate
  );
  const cancelledIds = new Set(
    bookings.filter((b) => b.status === 'cancelled' || b.status === 'no_show').map((b) => b.id)
  );
  const dayCheckins = checkins.filter(
    (c) => c.branch_id === branchId && c.created_at.slice(0, 10) === reportDate
  );
  const dayCheckouts = checkouts.filter(
    (c) => c.branch_id === branchId && c.created_at.slice(0, 10) === reportDate
  );
  const dayPayments = payments.filter(
    (p) =>
      p.branch_id === branchId &&
      p.paid_at.slice(0, 10) === reportDate &&
      !cancelledIds.has(p.booking_id) &&
      (p.status === 'paid' || p.status === 'partially_paid')
  );
  const dayExpenses = expenses.filter(
    (e) => e.branch_id === branchId && e.expense_date.slice(0, 10) === reportDate
  );

  let cash_total = 0;
  let upi_total = 0;
  let oyo_total = 0;
  let other_total = 0;

  for (const p of dayPayments) {
    const amt = Number(p.amount) || 0;
    if (p.method === 'cash') cash_total += amt;
    else if (p.method === 'upi') upi_total += amt;
    else if (p.method === 'oyo') oyo_total += amt;
    else other_total += amt;
  }

  cash_total = Number(cash_total.toFixed(2));
  upi_total = Number(upi_total.toFixed(2));
  oyo_total = Number(oyo_total.toFixed(2));
  other_total = Number(other_total.toFixed(2));

  const total_collected = Number((cash_total + upi_total + oyo_total + other_total).toFixed(2));
  const total_expenses = Number(
    dayExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0).toFixed(2)
  );
  const net_profit = Number((total_collected - total_expenses).toFixed(2));

  return {
    id: sanitizeFirestoreId(`report_${branchId}_${reportDate}`),
    branch_id: branchId,
    branch_name: clampString(branchName, 120),
    report_date: reportDate,
    total_bookings: dayBookings.length,
    total_checkins: dayCheckins.length,
    total_checkouts: dayCheckouts.length,
    cash_total,
    upi_total,
    oyo_total,
    other_total,
    total_collected,
    total_expenses,
    net_profit,
  };
}

