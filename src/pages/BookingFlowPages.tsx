import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatReadableError } from '../lib/firestoreErrors';
import { createBookingAtomic, recordPaymentAtomic } from '../services/firestoreLodge';
import {
  calculateBookingQuote,
  computeStayWindow,
  formatINR,
  hasRoomLockCollision,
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
  const [selectedRoomId, setSelectedRoomId] = useState<string>(selectedRoom?.id || '');
  const [selectedPgRoomId, setSelectedPgRoomId] = useState<string>('pg-room-1');
  const [selectedBedIds, setSelectedBedIds] = useState<string[]>([]);
  const [pgFullRoom, setPgFullRoom] = useState(false);
  const [guestsCount, setGuestsCount] = useState(1);
  const [extraBedsCount, setExtraBedsCount] = useState(0);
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

    const branchPgRooms = pgRooms
      .filter((pg) => pg.branch_id === branchId && pg.is_active)
      .map((pg) => {
        const roomLocked = hasRoomLockCollision(
          pg.id,
          window.checkInAt,
          window.checkOutAt,
          roomLocks
        );
        return {
          ...pg,
          beds: (pg.beds || []).map((bed) => ({
            ...bed,
            is_available_for_window:
              !roomLocked &&
              bed.status === 'available' &&
              (!bed.is_extra_bed || (pg.extra_beds_enabled && bed.is_permitted)),
          })),
        };
      });

    return {
      window,
      rooms: branchRooms,
      pgRooms: branchPgRooms,
    };
  }, [branchId, bookingType, checkInDate, checkInTime, checkOutDate, rooms, pgRooms, roomLocks]);

  useEffect(() => {
    if (bookingType !== 'pg') {
      const currentValid = availability.rooms.some(
        (r) => r.id === selectedRoomId && r.is_available_for_window
      );
      if (!currentValid) {
        const firstFree = availability.rooms.find((r) => r.is_available_for_window);
        setSelectedRoomId(firstFree?.id || '');
      }
    }
  }, [availability.rooms, bookingType, selectedRoomId]);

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
        selectedBedsCount: Math.max(1, selectedBedIds.length),
        extraBedsCount,
        pgFullRoom,
      });
    } catch {
      return { unitPrice: 0, extraBedUnitPrice: 0, totalAmount: 0 };
    }
  }, [
    branchId,
    bookingType,
    checkInDate,
    checkInTime,
    checkOutDate,
    pricing,
    selectedBedIds.length,
    extraBedsCount,
    pgFullRoom,
  ]);

  const toggleBed = (bedId: string) => {
    setSelectedBedIds((prev) =>
      prev.includes(bedId) ? prev.filter((id) => id !== bedId) : [...prev, bedId]
    );
  };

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
        throw new Error('No rooms are available for the selected dates and branch.');
      }
      if (bookingType === 'pg' && !pgFullRoom && selectedBedIds.length === 0) {
        throw new Error('Select at least one available PG bed or choose Full PG Room.');
      }

      const chosenRoom = availability.rooms.find((r) => r.id === selectedRoomId);
      const chosenPgRoom = availability.pgRooms.find((r) => r.id === selectedPgRoomId);
      const chosenBedCodes = (chosenPgRoom?.beds || [])
        .filter((b) => selectedBedIds.includes(b.id))
        .map((b) => b.bed_code);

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
        pgRoomId: bookingType === 'pg' ? selectedPgRoomId : null,
        pgRoomNumber: bookingType === 'pg' ? chosenPgRoom?.room_number || null : null,
        pgBedIds: bookingType === 'pg' ? selectedBedIds : [],
        pgBedCodes: bookingType === 'pg' ? chosenBedCodes : [],
        pgFullRoom: bookingType === 'pg' ? pgFullRoom : false,
        checkInDate,
        checkInTime,
        checkOutDate,
        guestsCount,
        extraBedsCount,
        paymentMethod,
        advancePaid: paymentMethod === 'online' ? 0 : advancePaid,
        paymentReference,
        specialRequests,
        source: actor.role === 'admin' ? 'admin' : actor.role === 'staff' || actor.role === 'manager' ? 'staff_desk' : 'online',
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

  const selectedPgRoom = availability.pgRooms.find((r) => r.id === selectedPgRoomId);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
          Live Room &amp; PG Reservation
        </p>
        <h1 className="mt-1 font-display text-4xl font-semibold text-stone-950 dark:text-stone-50">
          Book Your Stay at Blossom Inn Lodge
        </h1>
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
              {branches.map((b) => (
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
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    {b.total_standard_rooms} Rooms {b.has_pg ? '· 5 PG Rooms' : ''} · {b.phone}
                  </p>
                </button>
              ))}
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

          {/* Step 2: Live Room or PG Bed Selection */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold">
                2. {bookingType === 'pg' ? 'Select PG Room & Bed' : 'Choose Available Room'}
              </h2>
              <span className="font-mono-tabular text-xs text-emerald-700 dark:text-emerald-400">
                Real-Time Sync
              </span>
            </div>

            {bookingType !== 'pg' ? (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
                {availability.rooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={!r.is_available_for_window}
                    onClick={() => setSelectedRoomId(r.id)}
                    className={`rounded-lg border px-3 py-2.5 text-center transition ${
                      selectedRoomId === r.id
                        ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                        : r.is_available_for_window
                        ? 'border-stone-200 bg-white hover:border-[#C59B43] dark:border-stone-700 dark:bg-stone-950'
                        : 'cursor-not-allowed border-stone-100 bg-stone-100 text-stone-400 line-through dark:border-stone-800 dark:bg-stone-800/40'
                    }`}
                  >
                    <p className="font-mono-tabular text-sm font-semibold">{r.room_number}</p>
                    <p className="text-[10px] opacity-80">{r.is_ac ? 'AC' : 'Non-AC'}</p>
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap gap-2">
                  {availability.pgRooms.map((pg) => (
                    <button
                      key={pg.id}
                      type="button"
                      onClick={() => {
                        setSelectedPgRoomId(pg.id);
                        setSelectedBedIds([]);
                      }}
                      className={`rounded-lg border px-4 py-2 text-xs font-semibold ${
                        selectedPgRoomId === pg.id
                          ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                          : 'border-stone-300 dark:border-stone-700'
                      }`}
                    >
                      {pg.room_number}
                    </button>
                  ))}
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

                {!pgFullRoom && selectedPgRoom && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {selectedPgRoom.beds.map((bed) => {
                      const active = selectedBedIds.includes(bed.id);
                      return (
                        <button
                          key={bed.id}
                          type="button"
                          disabled={!bed.is_available_for_window}
                          onClick={() => toggleBed(bed.id)}
                          className={`rounded-lg border p-3 text-center text-xs transition ${
                            active
                              ? 'border-[#C59B43] bg-[#171412] text-white dark:bg-[#C59B43] dark:text-stone-950'
                              : bed.is_available_for_window
                              ? 'border-stone-200 hover:border-[#C59B43] dark:border-stone-700'
                              : 'cursor-not-allowed bg-stone-100 text-stone-400 line-through dark:bg-stone-800'
                          }`}
                        >
                          <p className="font-semibold">{bed.bed_code}</p>
                          <p className="mt-0.5 text-[10px]">
                            {bed.is_extra_bed ? 'Extra Bed' : 'Standard'}
                          </p>
                        </button>
                      );
                    })}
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
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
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
              {paymentMethod !== 'online' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Advance Amount Paid (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={quote.totalAmount}
                      value={advancePaid}
                      onChange={(e) => setAdvancePaid(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      UPI / OYO / Receipt Reference (Optional)
                    </label>
                    <input
                      type="text"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="UTR or OYO Booking Ref"
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-stone-200 bg-white p-6 space-y-5 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-2xl font-semibold">Reservation Summary</h3>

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
                <span className="text-stone-500">Base Tariff</span>
                <span className="font-mono-tabular">{formatINR(quote.unitPrice)}</span>
              </div>
              {extraBedsCount > 0 && (
                <div className="flex justify-between">
                  <span className="text-stone-500">Extra Bed Charge</span>
                  <span className="font-mono-tabular">
                    {extraBedsCount} × {formatINR(quote.extraBedUnitPrice)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold">Total Payable</span>
              <span className="font-mono-tabular text-2xl font-bold text-[#9A7426] dark:text-[#C59B43]">
                {formatINR(quote.totalAmount)}
              </span>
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

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setErrorMsg(null);
    try {
      let actor = user;
      if (!actor) actor = await signInWithGoogle();
      await recordPaymentAtomic({
        booking: liveBooking,
        amount,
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
          <div className="flex justify-between">
            <span className="text-stone-500">Total Amount</span>
            <span className="font-mono-tabular font-semibold">
              {formatINR(liveBooking.total_amount)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-500">Paid Amount</span>
            <span className="font-mono-tabular font-semibold">
              {formatINR(liveBooking.paid_amount)}
            </span>
          </div>
          <div className="flex justify-between text-base font-bold">
            <span>Remaining Balance</span>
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
              <label className="block text-xs font-medium">Amount (₹)</label>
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
  const { activeBooking, bookings, branches, navigate } = useApp();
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
  const waMessage = `Blossom Inn Lodge Confirmation\nBooking ID: ${booking.booking_code}\nBranch: ${branch?.name}\nRoom/Bed: ${
    booking.room_number ||
    `${booking.pg_room_number} (${booking.pg_bed_codes?.join(', ')})`
  }\nCheck-in: ${new Date(booking.check_in_at).toLocaleString()}\nTotal: ${formatINR(
    booking.total_amount
  )}`;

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
            <p className="text-xs text-stone-500">Allocation</p>
            <p className="font-mono-tabular font-semibold">
              {booking.room_number
                ? `Room ${booking.room_number}`
                : `${booking.pg_room_number} · ${booking.pg_bed_codes?.join(', ')}`}
            </p>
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
          <div>
            <p className="text-xs text-stone-500">Total Amount (Locked Rate)</p>
            <p className="font-mono-tabular text-lg font-bold">
              {formatINR(booking.total_amount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Payment Status</p>
            <p className="font-semibold capitalize">
              {booking.payment_status.replace('_', ' ')} · Paid{' '}
              {formatINR(booking.paid_amount)} ({booking.payment_method.toUpperCase()})
            </p>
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
