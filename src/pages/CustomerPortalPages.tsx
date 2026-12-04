import React, { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Calendar, ShieldCheck, User } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db } from '../firebase';
import { formatReadableError, handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { cancelBookingAtomic } from '../services/firestoreLodge';
import { clampString, formatINR } from '../utils/bookingRules';
import type { Booking } from '../types/lodge';

export const CustomerLoginPage: React.FC = () => {
  const { user, signInWithGoogle, navigate } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setErr(null);
    setLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (profile.role === 'admin') navigate('admin-dashboard');
      else if (profile.role === 'manager' || profile.role === 'staff') navigate('staff-dashboard');
      else navigate('my-bookings');
    } catch (error) {
      setErr(formatReadableError(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 space-y-5 dark:border-stone-800 dark:bg-stone-900">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            Guest Portal
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold">Customer Sign In</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
            Sign in securely with your verified Google account to view live reservations, download
            receipts, and manage upcoming stays.
          </p>
        </div>

        {user ? (
          <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Signed in as {user.full_name} ({user.email})
            </p>
            <button
              type="button"
              onClick={() => navigate('my-bookings')}
              className="w-full rounded-lg bg-[#171412] py-2.5 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Open My Bookings
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#171412] py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-[#C59B43] dark:text-stone-950"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{loading ? 'Connecting Google Account...' : 'Continue with Google'}</span>
          </button>
        )}

        {err && (
          <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {err}
          </p>
        )}
      </div>
    </div>
  );
};

export const CustomerRegisterPage: React.FC = () => {
  return <CustomerLoginPage />;
};

export const MyBookingsPage: React.FC = () => {
  const { user, bookings, payments, branches, opsLoading, navigate } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleCancel = async (booking: Booking) => {
    setErr(null);
    setBusyId(booking.id);
    try {
      await cancelBookingAtomic(booking);
    } catch (error) {
      setErr(formatReadableError(error));
    } finally {
      setBusyId(null);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Please sign in to view your bookings and receipts.
        </p>
        <button
          type="button"
          onClick={() => navigate('login')}
          className="mt-4 rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          Customer Login
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            Personal Stay History · Live Sync
          </p>
          <h1 className="mt-1 font-display text-4xl font-semibold">My Bookings</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('booking')}
          className="rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          New Reservation
        </button>
      </div>

      {err && (
        <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {err}
        </p>
      )}

      {opsLoading ? (
        <div className="h-32 animate-pulse rounded-xl bg-stone-200 dark:bg-stone-800" />
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center dark:border-stone-800 dark:bg-stone-900">
          <Calendar className="mx-auto h-8 w-8 text-stone-400" />
          <p className="mt-3 text-sm font-medium text-stone-700 dark:text-stone-300">
            No bookings linked to {user.email} yet.
          </p>
          <button
            type="button"
            onClick={() => navigate('booking')}
            className="mt-4 rounded-lg bg-[#171412] px-5 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
          >
            Book Your First Stay
          </button>
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 sm:hidden">
            {bookings.map((b) => {
              const branch = branches.find((br) => br.id === b.branch_id);
              const showRoomNumber = user.role !== 'customer';
              const allocationText = showRoomNumber
                ? b.room_number
                  ? `Room ${b.room_number}`
                  : b.pg_room_number
                : b.booking_type === 'pg'
                ? `PG Stay (${b.pg_bed_ids?.length || 1} Bed)`
                : `${b.rooms_count} Room · Assigned at Reception`;
              return (
                <div
                  key={b.id}
                  className="rounded-xl border border-stone-200 bg-white p-4 space-y-2.5 dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-sm font-bold">{b.booking_code}</span>
                    <span className="text-xs capitalize text-[#9A7426] dark:text-[#C59B43]">
                      {b.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    {branch?.slug === 'nahre' ? 'Nahre' : 'Dhankawadi'} · {allocationText}
                  </p>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-tabular">
                      {new Date(b.check_in_at).toLocaleDateString()} →{' '}
                      {new Date(b.check_out_at).toLocaleDateString()}
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      Total {formatINR(b.total_amount)} · Due {formatINR(b.remaining_amount)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('confirmation', { booking: b })}
                      className="text-xs font-semibold text-[#9A7426] underline dark:text-[#C59B43]"
                    >
                      View Receipt
                    </button>
                    {b.status === 'confirmed' && b.check_in_status === 'not_checked_in' && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => handleCancel(b)}
                        className="text-xs font-semibold text-red-600 underline"
                      >
                        {busyId === b.id ? 'Cancelling...' : 'Cancel Booking'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-950">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Accommodation</th>
                  <th className="px-4 py-3">Check-In / Out</th>
                  <th className="px-4 py-3">Total / Remaining</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {bookings.map((b) => {
                  const branch = branches.find((br) => br.id === b.branch_id);
                  const showRoomNumber = user.role !== 'customer';
                  const allocationText = showRoomNumber
                    ? b.room_number
                      ? `Room ${b.room_number}`
                      : `${b.pg_room_number} (${b.pg_bed_codes?.join(', ')})`
                    : b.booking_type === 'pg'
                    ? `PG Stay (${b.pg_bed_ids?.length || 1} Bed${
                        (b.pg_bed_ids?.length || 1) > 1 ? 's' : ''
                      })`
                    : `${b.rooms_count} Room (Assigned at Check-In)`;
                  return (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-mono-tabular font-semibold">
                        {b.booking_code}
                      </td>
                      <td className="px-4 py-3">
                        {branch?.slug === 'nahre' ? 'Nahre' : 'Dhankawadi'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">{allocationText}</td>
                      <td className="px-4 py-3 font-mono-tabular text-xs">
                        {new Date(b.check_in_at).toLocaleDateString()} →{' '}
                        {new Date(b.check_out_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular">
                        <div className="font-semibold">{formatINR(b.total_amount)}</div>
                        <div className="text-[11px] text-[#9A7426] dark:text-[#C59B43]">
                          Remaining: {formatINR(b.remaining_amount)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">
                        {b.status.replace('_', ' ')} · {b.payment_status.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => navigate('confirmation', { booking: b })}
                          className="text-xs font-semibold text-[#9A7426] hover:underline dark:text-[#C59B43]"
                        >
                          Receipt
                        </button>
                        {b.status === 'confirmed' && b.check_in_status === 'not_checked_in' && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => handleCancel(b)}
                            className="text-xs font-semibold text-red-600 hover:underline"
                          >
                            {busyId === b.id ? 'Cancelling...' : 'Cancel'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {payments.length > 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
          <h2 className="font-display text-2xl font-semibold">Payment History</h2>
          <div className="mt-4 divide-y divide-stone-100 text-sm dark:divide-stone-800">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-mono-tabular font-semibold">{p.booking_code}</p>
                  <p className="text-xs text-stone-500">
                    {p.method.toUpperCase()} · {new Date(p.paid_at).toLocaleString()}
                  </p>
                </div>
                <p className="font-mono-tabular font-semibold">{formatINR(p.amount)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const CustomerProfilePage: React.FC = () => {
  const { user, navigate } = useApp();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [mobile, setMobile] = useState(user?.mobile || '');
  const [address, setAddress] = useState(user?.address || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <button
          type="button"
          onClick={() => navigate('login')}
          className="rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          Sign In to View Profile
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      await updateDoc(doc(db, 'users', user.id), {
        full_name: clampString(fullName || user.full_name, 120),
        mobile: mobile.trim() ? clampString(mobile, 20) : null,
        address: address.trim() ? clampString(address, 300) : null,
        updatedAt: serverTimestamp(),
      }).catch((error) => handleFirestoreError(error, OperationType.UPDATE, `users/${user.id}`));
      setMsg('Profile updated in Cloud Firestore.');
    } catch (error) {
      setErr(formatReadableError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 space-y-5 dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex items-center gap-3">
          <User className="h-6 w-6 text-[#C59B43]" />
          <div>
            <h1 className="font-display text-3xl font-semibold">Guest Profile</h1>
            <p className="text-xs text-stone-500">{user.email}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 pt-2 text-sm sm:grid-cols-2">
          <div>
            <label className="block text-xs text-stone-500">Full Name</label>
            <input
              required
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
          <div>
            <label className="block text-xs text-stone-500">Mobile</label>
            <input
              type="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="10-digit mobile"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-stone-500">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Residential address"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
        </div>

        {err && <p className="text-xs text-red-600">{err}</p>}
        {msg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{msg}</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          {saving ? 'Saving...' : 'Save Contact Details'}
        </button>
      </form>
    </div>
  );
};
