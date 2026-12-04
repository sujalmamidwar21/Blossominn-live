import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  CreditCard,
  Printer,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatReadableError } from '../lib/firestoreErrors';
import { createBookingAtomic, recordPaymentAtomic } from '../services/firestoreLodge';
import {
  DEFAULT_COUPON_CODE,
  DEFAULT_COUPON_DISCOUNT_PERCENT,
  calculateBookingQuote,
  calculatePaymentBreakdown,
  computeStayWindow,
  formatINR,
  hasRoomLockCollision,
  type PaymentPlanOption,
} from '../utils/bookingRules';
import type { BookingType, PaymentMethod } from '../types/lodge';
import { BLOSSOM_LOGO_PATH } from '../data/blossomAssets';

export const BookingPage: React.FC = () => {
  const {
    branches,
    rooms,
    pgRooms,
    pricing,
    roomLocks,
    selectedBranchId,
    selectedRoom,
    user,
    system,
    signInWithGoogle,
    navigate,
  } = useApp();

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const [branchId, setBranchId] = useState(selectedBranchId || branches[0]?.id || '');
  const [bookingType, setBookingType] = useState<BookingType>('full_day');
  const [checkInDate, setCheckInDate] = useState(today);
  const [checkInTime, setCheckInTime] = useState('12:00');
  const [checkOutDate, setCheckOutDate] = useState(tomorrow);
  const [roomPreference, setRoomPreference] = useState<'any' | 'ac' | 'non_ac'>(
    selectedRoom ? (selectedRoom.is_ac ? 'ac' : 'non_ac') : 'any'
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string>(selectedRoom?.id || '');
  const [pgFullRoom, setPgFullRoom] = useState(false);
  const [pgBedsCount, setPgBedsCount] = useState<number>(1);
  const [guestsCount, setGuestsCount] = useState(1);
  const [extraBedsCount, setExtraBedsCount] = useState(0);
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlanOption>('partial');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [advancePaid, setAdvancePaid] = useState<number>(0);
  const [paymentReference, setPaymentReference] = useState('');

  const [customerName, setCustomerName] = useState(user?.full_name || '');
  const [mobile, setMobile] = useState(user?.mobile || '');
  const [email, setEmail] = useState(user?.email || '');
  const [address, setAddress] = useState(user?.address || '');
  const [specialRequests, setSpecialRequests] = useState('');

  const [submissionNonce, setSubmissionNonce] = useState(() =>
    `nonce_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const [submitting, setSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeBranch = branches.find((b) => b.id === branchId);

  useEffect(() => {
    if (!branchId && branches.length > 0) {
      setBranchId(branches[0].id);
    }
  }, [branchId, branches]);

  useEffect(() => {
    if (user) {
      if (!customerName) setCustomerName(user.full_name || '');
      if (!email) setEmail(user.email || '');
      if (!mobile && user.mobile) setMobile(user.mobile);
      if (!address && user.address) setAddress(user.address);
    }
  }, [user]);

  useEffect(() => {
    if (activeBranch && !activeBranch.has_pg && bookingType === 'pg') {
      setBookingType('full_day');
    }
  }, [activeBranch, bookingType]);

  // Compute live availability directly from Firestore rooms, pgRooms & roomLocks
  const availability = useMemo(() => {
    let window = { checkInAt: '', checkOutAt: '', nightsOrUnits: 1 };
    try {
      window = computeStayWindow({
        bookingType,
        checkInDate,
        checkInTime,
        checkOutDate,
      });
    } catch {
      // Keep fallback window if date temporarily cleared
    }

    const branchRooms = rooms
      .filter((r) => r.branch_id === branchId && r.is_active)
      .map((r) => ({
        ...r,
        is_available_for_window:
          r.status !== 'maintenance' &&
          r.status !== 'occupied' &&
          !hasRoomLockCollision(r.id, window.checkInAt, window.checkOutAt, roomLocks),
      }));

    const availableRooms = branchRooms.filter((r) => r.is_available_for_window);
    const availableAcRooms = availableRooms.filter((r) => r.is_ac);
    const availableNonAcRooms = availableRooms.filter((r) => !r.is_ac);

    const branchPgRooms = pgRooms
      .filter((pg) => pg.branch_id === branchId && pg.is_active)
      .map((pg) => {
        const roomLocked = hasRoomLockCollision(
          pg.id,
          window.checkInAt,
          window.checkOutAt,
          roomLocks
        );
        const beds = (pg.beds || []).map((bed) => ({
          ...bed,
          is_available_for_window:
            !roomLocked &&
            bed.status === 'available' &&
            (!bed.is_extra_bed || (pg.extra_beds_enabled && bed.is_permitted)),
        }));
        const availableStandardBeds = beds.filter(
          (b) => !b.is_extra_bed && b.is_available_for_window
        );
        const availableAllBeds = beds.filter((b) => b.is_available_for_window);
        return {
          ...pg,
          beds,
          roomLocked,
          availableStandardBeds,
          availableAllBeds,
        };
      });

    const totalAvailablePgBeds = branchPgRooms.reduce(
      (sum, pg) => sum + pg.availableAllBeds.length,
      0
    );
    const totalAvailableFullPgRooms = branchPgRooms.filter(
      (pg) => !pg.roomLocked && pg.availableStandardBeds.length >= pg.standard_beds_count
    ).length;

    return {
      window,
      rooms: branchRooms,
      availableRooms,
      availableAcRooms,
      availableNonAcRooms,
      pgRooms: branchPgRooms,
      totalAvailablePgBeds,
      totalAvailableFullPgRooms,
    };
  }, [branchId, bookingType, checkInDate, checkInTime, checkOutDate, rooms, pgRooms, roomLocks]);

  // Reset room preference if selected preference isn't available on the chosen branch
  useEffect(() => {
    if (
      roomPreference === 'non_ac' &&
      availability.rooms.length > 0 &&
      availability.rooms.every((r) => r.is_ac)
    ) {
      setRoomPreference('any');
    }
  }, [availability.rooms, roomPreference]);

  // Quietly auto-assign an available room behind the scenes (customers never see room numbers)
  useEffect(() => {
    if (bookingType !== 'pg') {
      const candidatePool =
        roomPreference === 'ac'
          ? availability.availableAcRooms
          : roomPreference === 'non_ac'
          ? availability.availableNonAcRooms
          : availability.availableRooms;

      const currentStillValid = candidatePool.some((r) => r.id === selectedRoomId);
      if (!currentStillValid) {
        setSelectedRoomId(candidatePool[0]?.id || '');
      }
    }
  }, [
    availability.availableRooms,
    availability.availableAcRooms,
    availability.availableNonAcRooms,
    bookingType,
    roomPreference,
    selectedRoomId,
  ]);

  // Auto-select PG room & beds behind the scenes matching requested bed count
  const autoAssignedPg = useMemo(() => {
    if (bookingType !== 'pg') return null;
    if (pgFullRoom) {
      const fullCandidate = availability.pgRooms.find(
        (pg) => !pg.roomLocked && pg.availableStandardBeds.length >= pg.standard_beds_count
      );
      if (!fullCandidate) return null;
      return {
        pgRoom: fullCandidate,
        beds: fullCandidate.availableStandardBeds.slice(0, fullCandidate.standard_beds_count),
      };
    }
    const desiredCount = Math.max(1, pgBedsCount);
    const candidate = availability.pgRooms.find(
      (pg) => pg.availableAllBeds.length >= desiredCount
    );
    if (!candidate) return null;
    return {
      pgRoom: candidate,
      beds: candidate.availableAllBeds.slice(0, desiredCount),
    };
  }, [availability.pgRooms, bookingType, pgFullRoom, pgBedsCount]);

  const quote = useMemo(() => {
    try {
      const w = computeStayWindow({
        bookingType,
        checkInDate,
        checkInTime,
        checkOutDate,
      });
      const branchPricing = pricing.filter((p) => p.branch_id === branchId);
      return calculateBookingQuote({
        bookingType,
        pricingRules: branchPricing,
        nightsOrUnits: w.nightsOrUnits,
        selectedBedsCount: Math.max(1, pgBedsCount),
        extraBedsCount,
        pgFullRoom,
        discountPercent: DEFAULT_COUPON_DISCOUNT_PERCENT,
        couponCode: DEFAULT_COUPON_CODE,
      });
    } catch {
      return {
        unitPrice: 0,
        extraBedUnitPrice: 0,
        baseAmount: 0,
        extraBedAmount: 0,
        subtotalAmount: 0,
        couponCode: DEFAULT_COUPON_CODE,
        discountPercent: DEFAULT_COUPON_DISCOUNT_PERCENT,
        discountAmount: 0,
        totalAmount: 0,
      };
    }
  }, [
    branchId,
    bookingType,
    checkInDate,
    checkInTime,
    checkOutDate,
    pricing,
    pgBedsCount,
    extraBedsCount,
    pgFullRoom,
  ]);

  // Clamp custom advance if total amount drops below it
  useEffect(() => {
    if (advancePaid > quote.totalAmount) {
      setAdvancePaid(quote.totalAmount);
    }
  }, [quote.totalAmount, advancePaid]);

  const paymentSummary = useMemo(
    () =>
      calculatePaymentBreakdown({
        totalAmount: quote.totalAmount,
        paymentPlan,
        customAdvance: advancePaid,
        isPostConfirmSettlement: paymentMethod === 'online',
      }),
    [quote.totalAmount, paymentPlan, advancePaid, paymentMethod]
  );

  const handleGoogleAuth = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      let actor = user;
      if (!actor) {
        actor = await signInWithGoogle();
      }
      if (!system.seedInitialized) {
        throw new Error(
          'Branch catalog is waiting for initial Super Admin sign-in to initialize Firestore collections.'
        );
      }
      if (bookingType !== 'pg' && !selectedRoomId) {
        throw new Error('No rooms are available for the selected dates and room preference.');
      }
      if (bookingType === 'pg' && !autoAssignedPg) {
        throw new Error(
          pgFullRoom
            ? 'No full PG rooms are available for the selected dates.'
            : 'Not enough PG beds are available for the selected dates.'
        );
      }

      const chosenRoom = availability.rooms.find((r) => r.id === selectedRoomId);
      const chosenPgRoom = autoAssignedPg?.pgRoom;
      const chosenBedIds = autoAssignedPg?.beds.map((b) => b.id) || [];
      const chosenBedCodes = autoAssignedPg?.beds.map((b) => b.bed_code) || [];

      const booking = await createBookingAtomic({
        actor,
        branchId,
        customerName,
        mobile,
        email,
        address,
        bookingType,
        roomId: bookingType === 'pg' ? null : selectedRoomId,
        roomNumber: bookingType === 'pg' ? null : chosenRoom?.room_number || null,
        pgRoomId: bookingType === 'pg' ? chosenPgRoom?.id || null : null,
        pgRoomNumber: bookingType === 'pg' ? chosenPgRoom?.room_number || null : null,
        pgBedIds: bookingType === 'pg' ? chosenBedIds : [],
        pgBedCodes: bookingType === 'pg' ? chosenBedCodes : [],
        pgFullRoom: bookingType === 'pg' ? pgFullRoom : false,
        checkInDate,
        checkInTime,
        checkOutDate,
        guestsCount,
        extraBedsCount,
        paymentMethod,
        advancePaid: paymentSummary.payableNow,
        paymentReference,
        specialRequests,
        source:
          actor.role === 'admin'
            ? 'admin'
            : actor.role === 'staff' || actor.role === 'manager'
            ? 'staff_desk'
            : 'online',
        pricingRules: pricing,
        existingRoomLocks: roomLocks,
        submissionNonce,
      });

      setSubmissionNonce(`nonce_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

      if (paymentMethod === 'online' && booking.remaining_amount > 0) {
        navigate('payment', { booking });
      } else {
        navigate('confirmation', { booking });
      }
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const hasNonAcRooms = availability.rooms.some((r) => !r.is_ac);
  const matchingAvailableCount =
    roomPreference === 'ac'
      ? availability.availableAcRooms.length
      : roomPreference === 'non_ac'
      ? availability.availableNonAcRooms.length
      : availability.availableRooms.length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            Live Room &amp; PG Reservation
          </p>
          <h1 className="mt-1 font-display text-4xl font-semibold text-stone-950 dark:text-stone-50">
            Book Your Stay at Blossom Inn Lodge
          </h1>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Tag className="h-4 w-4 shrink-0" />
          <span>
            Coupon <strong className="font-mono-tabular">{DEFAULT_COUPON_CODE}</strong> Applied ·{' '}
            <strong>{DEFAULT_COUPON_DISCOUNT_PERCENT}% Instant Discount</strong> on Every Booking
          </span>
        </div>
      </div>

      {!system.seedInitialized && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <strong>Firestore Initial Setup Needed:</strong> Branch &amp; room documents are
          displaying default schedules. Once Super Admin signs in via Admin Login, all rooms and
          rates are initialized into Cloud Firestore automatically without overwriting data.
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Step 1: Branch & Stay Type */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <h2 className="font-display text-2xl font-semibold">
              1. Select Branch &amp; Stay Type
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {branches.map((b) => {
                const branchAvailableNow = rooms.filter(
                  (r) =>
                    r.branch_id === b.id &&
                    r.is_active &&
                    r.status !== 'maintenance' &&
                    r.status !== 'occupied'
                ).length;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBranchId(b.id)}
                    className={`rounded-xl border p-4 text-left transition ${
                      branchId === b.id
                        ? 'border-[#C59B43] bg-[#FAF8F5] ring-1 ring-[#C59B43] dark:bg-stone-800/80'
                        : 'border-stone-200 hover:border-stone-300 dark:border-stone-700'
                    }`}
                  >
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {b.name}
                    </p>
                    <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      {branchAvailableNow} rooms available {b.has_pg ? '· PG Beds Available' : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                      {b.phone}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {[
                { id: 'full_day', label: 'Full-Day Stay (12 PM – 11 AM)' },
                { id: 'three_hour', label: 'Three-Hour Short Stay' },
                ...(activeBranch?.has_pg
                  ? [{ id: 'pg', label: 'PG Accommodation (Nahre)' }]
                  : []),
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBookingType(opt.id as BookingType)}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                    bookingType === opt.id
                      ? 'bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                      : 'border border-stone-300 text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Dates & Times */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Check-In Date
                </label>
                <input
                  required
                  type="date"
                  min={today}
                  value={checkInDate}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>

              {bookingType === 'three_hour' ? (
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Start Time (3 Hours)
                  </label>
                  <input
                    required
                    type="time"
                    value={checkInTime}
                    onChange={(e) => setCheckInTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Check-Out Date (11:00 AM)
                  </label>
                  <input
                    required
                    type="date"
                    min={checkInDate}
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Guests / Extra Beds
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={guestsCount}
                    onChange={(e) => setGuestsCount(Number(e.target.value))}
                    aria-label="Number of guests"
                    className="w-1/2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                  />
                  <select
                    value={extraBedsCount}
                    onChange={(e) => setExtraBedsCount(Number(e.target.value))}
                    aria-label="Extra beds"
                    className="w-1/2 rounded-lg border border-stone-300 bg-white px-2 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                  >
                    <option value={0}>0 Extra Beds</option>
                    <option value={1}>1 Extra Bed</option>
                    <option value={2}>2 Extra Beds</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Step 2: Live Room Availability Count (Room numbers hidden from customers) */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold">
                2. {bookingType === 'pg' ? 'Live PG Availability' : 'Live Room Availability'}
              </h2>
              <span className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Real-Time Count
              </span>
            </div>

            {bookingType !== 'pg' ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-stone-200 bg-[#FAF8F5] p-5 sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-950">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <BedDouble className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="font-mono-tabular text-2xl font-bold text-stone-950 dark:text-stone-50">
                        {matchingAvailableCount}{' '}
                        <span className="text-sm font-medium text-stone-500 dark:text-stone-400">
                          of {availability.rooms.length} Rooms Available
                        </span>
                      </p>
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        {matchingAvailableCount > 0
                          ? 'Instant confirmation · Room is allocated privately at reception during check-in.'
                          : 'No rooms available for the selected dates or room preference.'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`self-start rounded-lg px-3 py-1.5 text-xs font-semibold sm:self-center ${
                      matchingAvailableCount > 0
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                    }`}
                  >
                    {matchingAvailableCount > 0 ? 'Available to Book' : 'Sold Out'}
                  </span>
                </div>

                {/* Room Category Preference Counts (without exposing room numbers) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setRoomPreference('any')}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      roomPreference === 'any'
                        ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                        : 'border-stone-200 hover:border-[#C59B43] dark:border-stone-700'
                    }`}
                  >
                    <p className="text-xs font-semibold">Any Available Room</p>
                    <p className="mt-1 font-mono-tabular text-sm font-bold">
                      {availability.availableRooms.length} Available
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={availability.availableAcRooms.length === 0}
                    onClick={() => setRoomPreference('ac')}
                    className={`rounded-xl border p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      roomPreference === 'ac'
                        ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                        : 'border-stone-200 hover:border-[#C59B43] dark:border-stone-700'
                    }`}
                  >
                    <p className="text-xs font-semibold">AC Room Preference</p>
                    <p className="mt-1 font-mono-tabular text-sm font-bold">
                      {availability.availableAcRooms.length} AC Available
                    </p>
                  </button>

                  {hasNonAcRooms && (
                    <button
                      type="button"
                      disabled={availability.availableNonAcRooms.length === 0}
                      onClick={() => setRoomPreference('non_ac')}
                      className={`rounded-xl border p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        roomPreference === 'non_ac'
                          ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                          : 'border-stone-200 hover:border-[#C59B43] dark:border-stone-700'
                      }`}
                    >
                      <p className="text-xs font-semibold">Non-AC Room Preference</p>
                      <p className="mt-1 font-mono-tabular text-sm font-bold">
                        {availability.availableNonAcRooms.length} Non-AC Available
                      </p>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-stone-200 bg-[#FAF8F5] p-5 sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-950">
                  <div>
                    <p className="font-mono-tabular text-2xl font-bold text-stone-950 dark:text-stone-50">
                      {availability.totalAvailablePgBeds}{' '}
                      <span className="text-sm font-medium text-stone-500 dark:text-stone-400">
                        PG Beds Available ({availability.totalAvailableFullPgRooms} Full PG Suites)
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
                      Room &amp; bed allocation is confirmed privately at Nahre reception on arrival.
                    </p>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
                  <input
                    type="checkbox"
                    checked={pgFullRoom}
                    onChange={(e) => setPgFullRoom(e.target.checked)}
                    className="rounded border-stone-300"
                  />
                  <span>Book entire PG room (all 3 standard beds)</span>
                </label>

                {!pgFullRoom && (
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Number of PG Beds Required
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[1, 2, 3].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setPgBedsCount(count)}
                          className={`rounded-lg border px-4 py-2 text-xs font-semibold transition ${
                            pgBedsCount === count
                              ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                              : 'border-stone-300 text-stone-700 hover:border-[#C59B43] dark:border-stone-700 dark:text-stone-300'
                          }`}
                        >
                          {count} {count === 1 ? 'PG Bed' : 'PG Beds'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 3: Guest & Payment Details */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold">3. Guest &amp; Payment Details</h2>
              {!user && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleGoogleAuth}
                  className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-100"
                >
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Full Name *
                </label>
                <input
                  required
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter full name"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Mobile Number *
                </label>
                <input
                  required
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="guest@example.com"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    const nextMethod = e.target.value as PaymentMethod;
                    setPaymentMethod(nextMethod);
                    if (nextMethod === 'cash') {
                      setPaymentPlan('pay_at_hotel');
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash at Reception</option>
                  <option value="oyo">OYO Pay</option>
                  <option value="other">Other</option>
                  <option value="online">Settle Balance After Confirmation</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="City / Residential address"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Special Requests
                </label>
                <input
                  type="text"
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Early check-in, quiet floor, extra pillow..."
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>

              {/* Payment Option Selector with Live Remaining Amount Calculation */}
              {paymentMethod !== 'online' && (
                <div className="sm:col-span-2 space-y-4 rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 dark:border-stone-800 dark:bg-stone-950">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                      Choose Payment Option
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {[
                        {
                          id: 'full' as PaymentPlanOption,
                          label: 'Pay Full Amount',
                          sub: `Pay ${formatINR(quote.totalAmount)} · ₹0 Remaining`,
                        },
                        {
                          id: 'partial' as PaymentPlanOption,
                          label: 'Pay Advance / Partial',
                          sub: 'Enter advance & see remaining',
                        },
                        {
                          id: 'pay_at_hotel' as PaymentPlanOption,
                          label: 'Pay at Reception',
                          sub: `₹0 Now · ${formatINR(quote.totalAmount)} Remaining`,
                        },
                      ].map((plan) => (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setPaymentPlan(plan.id)}
                          className={`rounded-lg border p-3 text-left transition ${
                            paymentPlan === plan.id
                              ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                              : 'border-stone-200 bg-white text-stone-800 hover:border-[#C59B43] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
                          }`}
                        >
                          <p className="text-xs font-semibold">{plan.label}</p>
                          <p className="mt-0.5 text-[11px] opacity-80">{plan.sub}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {paymentPlan === 'partial' && (
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Advance Amount Paying Now (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={quote.totalAmount}
                          value={advancePaid}
                          onChange={(e) => setAdvancePaid(Math.max(0, Number(e.target.value)))}
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-900"
                        />
                      </div>
                    )}
                    {paymentPlan !== 'pay_at_hotel' && (
                      <div className={paymentPlan === 'full' ? 'sm:col-span-2' : ''}>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          UPI / OYO / Receipt Reference (Optional)
                        </label>
                        <input
                          type="text"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder="UTR or OYO Booking Ref"
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-900"
                        />
                      </div>
                    )}
                  </div>

                  {/* Live Payment Breakdown Strip */}
                  <div className="grid grid-cols-3 gap-2 border-t border-stone-200 pt-3 text-center dark:border-stone-800">
                    <div className="rounded-lg bg-white p-2.5 dark:bg-stone-900">
                      <p className="text-[11px] text-stone-500">Final Total</p>
                      <p className="font-mono-tabular text-sm font-bold text-stone-900 dark:text-stone-100">
                        {formatINR(paymentSummary.totalAmount)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white p-2.5 dark:bg-stone-900">
                      <p className="text-[11px] text-stone-500">Paying Now</p>
                      <p className="font-mono-tabular text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {formatINR(paymentSummary.payableNow)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white p-2.5 dark:bg-stone-900">
                      <p className="text-[11px] text-stone-500">Remaining</p>
                      <p className="font-mono-tabular text-sm font-bold text-[#9A7426] dark:text-[#C59B43]">
                        {formatINR(paymentSummary.remainingAmount)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-stone-200 bg-white p-6 space-y-5 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-2xl font-semibold">Reservation Summary</h3>

            {/* Always-on 10% Coupon Banner */}
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                <Tag className="h-4 w-4 shrink-0" />
                <div>
                  <p className="font-mono-tabular font-bold">{DEFAULT_COUPON_CODE}</p>
                  <p className="text-[11px] opacity-90">
                    {quote.discountPercent}% Discount Always Active
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                -{formatINR(quote.discountAmount)}
              </span>
            </div>

            <div className="space-y-2.5 border-b border-stone-100 pb-4 text-sm dark:border-stone-800">
              <div className="flex justify-between">
                <span className="text-stone-500">Branch</span>
                <span className="font-medium text-right">
                  {activeBranch?.slug === 'nahre' ? 'Nahre (Nare) Branch' : 'Dhankawadi Branch'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Stay Type</span>
                <span className="font-medium capitalize">{bookingType.replace('_', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Availability</span>
                <span className="font-mono-tabular font-medium text-emerald-700 dark:text-emerald-400">
                  {bookingType === 'pg'
                    ? `${availability.totalAvailablePgBeds} PG Beds Available`
                    : `${matchingAvailableCount} Rooms Available`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">
                  Base Tariff
                  {bookingType === 'full_day'
                    ? ` (${availability.window.nightsOrUnits} night${
                        availability.window.nightsOrUnits > 1 ? 's' : ''
                      })`
                    : bookingType === 'pg' && !pgFullRoom
                    ? ` (${pgBedsCount} bed${pgBedsCount > 1 ? 's' : ''})`
                    : ''}
                </span>
                <span className="font-mono-tabular">{formatINR(quote.baseAmount)}</span>
              </div>
              {extraBedsCount > 0 && (
                <div className="flex justify-between">
                  <span className="text-stone-500">Extra Bed Charge ({extraBedsCount})</span>
                  <span className="font-mono-tabular">{formatINR(quote.extraBedAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-stone-200 pt-2 dark:border-stone-800">
                <span className="text-stone-500">Subtotal</span>
                <span className="font-mono-tabular font-medium">
                  {formatINR(quote.subtotalAmount)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Coupon Discount ({quote.discountPercent}% OFF)</span>
                <span className="font-mono-tabular font-semibold">
                  -{formatINR(quote.discountAmount)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">Total Payable</span>
                <span className="font-mono-tabular text-2xl font-bold text-stone-950 dark:text-stone-50">
                  {formatINR(paymentSummary.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-stone-500">Paying Now ({paymentMethod.toUpperCase()})</span>
                <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatINR(paymentSummary.payableNow)}
                </span>
              </div>
              <div className="flex items-baseline justify-between rounded-xl border border-[#C59B43]/40 bg-[#FAF8F5] px-3.5 py-2.5 dark:bg-stone-950">
                <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Remaining Amount
                </span>
                <span className="font-mono-tabular text-lg font-bold text-[#9A7426] dark:text-[#C59B43]">
                  {formatINR(paymentSummary.remainingAmount)}
                </span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#171412] py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-[#C59B43] dark:text-stone-950"
            >
              {submitting
                ? 'Confirming Reservation...'
                : !user
                ? 'Sign In with Google & Confirm Booking'
                : paymentMethod === 'online'
                ? 'Reserve & Settle Payment'
                : 'Confirm Booking'}
            </button>

            <p className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#C59B43]" />
              <span>Firestore transactional lock prevents duplicate bookings &amp; payments.</span>
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
};

export const PaymentPage: React.FC = () => {
  const { activeBooking, bookings, user, signInWithGoogle, navigate } = useApp();
  const liveBooking =
    (activeBooking && bookings.find((b) => b.id === activeBooking.id)) || activeBooking;

  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [amount, setAmount] = useState<number>(liveBooking?.remaining_amount || 0);
  const [referenceNo, setReferenceNo] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (liveBooking) {
      setAmount(liveBooking.remaining_amount);
    }
  }, [liveBooking?.remaining_amount]);

  if (!liveBooking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          No active booking selected for payment.
        </p>
        <button
          type="button"
          onClick={() => navigate('booking')}
          className="mt-4 rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          Start New Booking
        </button>
      </div>
    );
  }

  const clampedPayAmount = Math.max(0, Math.min(liveBooking.remaining_amount, Number(amount) || 0));
  const remainingAfterThisPayment = Number(
    Math.max(0, liveBooking.remaining_amount - clampedPayAmount).toFixed(2)
  );

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setErrorMsg(null);
    try {
      let actor = user;
      if (!actor) actor = await signInWithGoogle();
      await recordPaymentAtomic({
        booking: liveBooking,
        amount: clampedPayAmount,
        method,
        referenceNo,
        actor,
        submissionSalt: `${liveBooking.id}_${Date.now()}`,
      });
      navigate('confirmation', { booking: liveBooking });
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <form
        onSubmit={handleRecordPayment}
        className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6 dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex items-center gap-3">
          <CreditCard className="h-6 w-6 text-[#C59B43]" />
          <div>
            <p className="text-xs text-stone-500">Booking Reference</p>
            <h1 className="font-mono-tabular text-2xl font-semibold">
              {liveBooking.booking_code}
            </h1>
          </div>
        </div>

        <div className="space-y-2 border-y border-stone-100 py-4 text-sm dark:border-stone-800">
          {liveBooking.subtotal_amount !== undefined && (
            <div className="flex justify-between">
              <span className="text-stone-500">Subtotal</span>
              <span className="font-mono-tabular">{formatINR(liveBooking.subtotal_amount)}</span>
            </div>
          )}
          {liveBooking.discount_amount !== undefined && liveBooking.discount_amount > 0 && (
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
              <span>
                Coupon {liveBooking.coupon_code || DEFAULT_COUPON_CODE} (
                {liveBooking.discount_percent || DEFAULT_COUPON_DISCOUNT_PERCENT}% OFF)
              </span>
              <span className="font-mono-tabular font-semibold">
                -{formatINR(liveBooking.discount_amount)}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-stone-500">Total Payable</span>
            <span className="font-mono-tabular font-semibold">
              {formatINR(liveBooking.total_amount)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-500">Paid So Far</span>
            <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
              {formatINR(liveBooking.paid_amount)}
            </span>
          </div>
          <div className="flex justify-between text-base font-bold">
            <span>Current Remaining Balance</span>
            <span className="font-mono-tabular text-[#9A7426] dark:text-[#C59B43]">
              {formatINR(liveBooking.remaining_amount)}
            </span>
          </div>
        </div>

        {liveBooking.remaining_amount > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">Payment Mode</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="oyo">OYO Pay</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Paying Now (₹)</label>
              <input
                required
                type="number"
                min={1}
                max={liveBooking.remaining_amount}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div className="sm:col-span-2 flex items-center justify-between rounded-xl border border-[#C59B43]/40 bg-[#FAF8F5] px-4 py-3 text-sm dark:bg-stone-950">
              <span className="font-medium text-stone-700 dark:text-stone-300">
                Remaining Balance After This Payment
              </span>
              <span className="font-mono-tabular text-base font-bold text-[#9A7426] dark:text-[#C59B43]">
                {formatINR(remainingAfterThisPayment)}
              </span>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">
                Transaction / UTR / OYO Reference Number
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="Optional reference to prevent duplicate entries"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          {liveBooking.remaining_amount > 0 && (
            <button
              type="submit"
              disabled={processing}
              className="flex-1 rounded-lg bg-[#171412] px-4 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-[#C59B43] dark:text-stone-950"
            >
              {processing ? 'Recording Payment...' : 'Record Verified Payment'}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('confirmation', { booking: liveBooking })}
            className="rounded-lg border border-stone-300 px-5 py-3 text-sm font-medium text-stone-700 dark:border-stone-700 dark:text-stone-200"
          >
            Pay at Reception &amp; View Receipt
          </button>
        </div>
      </form>
    </div>
  );
};

export const ConfirmationPage: React.FC = () => {
  const { activeBooking, bookings, branches, user, navigate } = useApp();
  const booking =
    (activeBooking && bookings.find((b) => b.id === activeBooking.id)) || activeBooking;

  if (!booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          No booking confirmation found.
        </p>
        <button
          type="button"
          onClick={() => navigate('home')}
          className="mt-4 rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Return Home
        </button>
      </div>
    );
  }

  const branch = branches.find((b) => b.id === booking.branch_id);
  const canViewRoomNumber =
    user?.role === 'admin' || user?.role === 'manager' || user?.role === 'staff';

  const allocationLabel = canViewRoomNumber
    ? booking.room_number
      ? `Room ${booking.room_number}`
      : `${booking.pg_room_number} · ${booking.pg_bed_codes?.join(', ')}`
    : booking.booking_type === 'pg'
    ? `PG Stay (${booking.pg_bed_ids?.length || 1} Bed${
        (booking.pg_bed_ids?.length || 1) > 1 ? 's' : ''
      } · Assigned at Reception)`
    : `${booking.rooms_count} Room Reserved (Assigned at Reception)`;

  const waMessage = `Blossom Inn Lodge Confirmation\nBooking ID: ${booking.booking_code}\nBranch: ${branch?.name}\nStay: ${allocationLabel}\nCheck-in: ${new Date(
    booking.check_in_at
  ).toLocaleString()}\nTotal: ${formatINR(booking.total_amount)}\nPaid: ${formatINR(
    booking.paid_amount
  )}\nRemaining: ${formatINR(booking.remaining_amount)}`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6 dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-center dark:border-stone-800">
          <div className="flex items-center gap-3">
            <img
              src={BLOSSOM_LOGO_PATH}
              alt="Blossom Inn"
              className="h-12 w-auto rounded bg-white p-1"
            />
            <div>
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Booking Confirmed
                </span>
              </div>
              <h1 className="font-mono-tabular text-2xl font-bold text-stone-950 dark:text-stone-50">
                {booking.booking_code}
              </h1>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-2.5 self-start">
            <QRCodeSVG
              value={`BLOSSOM-INN|${booking.booking_code}|${booking.total_amount}`}
              size={84}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-stone-500">Guest Name</p>
            <p className="font-semibold">{booking.customer_name}</p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Branch</p>
            <p className="font-semibold">{branch?.name}</p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Room Allocation</p>
            <p className="font-semibold">{allocationLabel}</p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Stay Type</p>
            <p className="font-semibold capitalize">
              {booking.booking_type.replace('_', ' ')}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Check-In</p>
            <p className="font-mono-tabular font-medium">
              {new Date(booking.check_in_at).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Check-Out</p>
            <p className="font-mono-tabular font-medium">
              {new Date(booking.check_out_at).toLocaleString()}
            </p>
          </div>
        </div>

        {/* Complete Financial Breakdown */}
        <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 space-y-2 text-sm dark:border-stone-800 dark:bg-stone-950">
          {booking.subtotal_amount !== undefined && (
            <div className="flex justify-between">
              <span className="text-stone-500">Subtotal</span>
              <span className="font-mono-tabular">{formatINR(booking.subtotal_amount)}</span>
            </div>
          )}
          {booking.discount_amount !== undefined && booking.discount_amount > 0 && (
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
              <span>
                Coupon {booking.coupon_code || DEFAULT_COUPON_CODE} (
                {booking.discount_percent || DEFAULT_COUPON_DISCOUNT_PERCENT}% OFF)
              </span>
              <span className="font-mono-tabular font-semibold">
                -{formatINR(booking.discount_amount)}
              </span>
            </div>
          )}
          <div className="flex justify-between font-semibold">
            <span>Total Payable</span>
            <span className="font-mono-tabular">{formatINR(booking.total_amount)}</span>
          </div>
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <span>
              Paid ({booking.payment_method.toUpperCase()} ·{' '}
              {booking.payment_status.replace('_', ' ')})
            </span>
            <span className="font-mono-tabular font-semibold">
              {formatINR(booking.paid_amount)}
            </span>
          </div>
          <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold dark:border-stone-800">
            <span>Remaining Balance</span>
            <span className="font-mono-tabular text-[#9A7426] dark:text-[#C59B43]">
              {formatINR(booking.remaining_amount)}
            </span>
          </div>
        </div>

        <div className="no-print flex flex-wrap gap-3 border-t border-stone-200 pt-6 dark:border-stone-800">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#171412] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
          >
            <Printer className="h-4 w-4" />
            <span>Print / Save PDF Receipt</span>
          </button>
          {branch && (
            <a
              href={`https://wa.me/${branch.whatsapp}?text=${encodeURIComponent(waMessage)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <span>Share via WhatsApp</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="ml-auto rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 dark:border-stone-700 dark:text-stone-200"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
};
