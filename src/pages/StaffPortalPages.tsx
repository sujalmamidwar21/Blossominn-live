import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BedDouble,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileBarChart2,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  PlusCircle,
  Printer,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { formatReadableError } from '../lib/firestoreErrors';
import {
  createBookingAtomic,
  createExpenseRecord,
  generateAndSaveDailyReport,
  performCheckInAtomic,
  performCheckOutAtomic,
  recordPaymentAtomic,
  updateRoomStatusInFirestore,
} from '../services/firestoreLodge';
import {
  calculateBookingQuote,
  calculateFinancialSummary,
  computeStayWindow,
  DEFAULT_BRANCH_IDS,
  formatINR,
  hasRoomLockCollision,
} from '../utils/bookingRules';
import type {
  Booking,
  BookingType,
  ExpenseRecord,
  PaymentMethod,
  RoomStatus,
} from '../types/lodge';

const PIE_COLORS = ['#171412', '#C59B43', '#047857', '#78716C'];

export const StaffLoginPage: React.FC = () => {
  const { user, signInWithGoogle, logout, navigate } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (profile.role === 'admin') navigate('admin-dashboard');
      else if (profile.role === 'manager' || profile.role === 'staff') navigate('staff-dashboard');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 space-y-5 dark:border-stone-800 dark:bg-stone-900">
        <div>
          <div className="flex items-center gap-2.5 text-[#9A7426] dark:text-[#C59B43]">
            <KeyRound className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-widest">
              Branch Desk Portal
            </span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold">Manager &amp; Staff Sign In</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
            Sign in with the Google email provisioned by Super Admin under Staff &amp; Managers.
          </p>
        </div>

        {user && (user.role === 'staff' || user.role === 'manager' || user.role === 'admin') ? (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Authorized as {user.role.toUpperCase()} ({user.email})
            </p>
            <button
              type="button"
              onClick={() => navigate('staff-dashboard')}
              className="w-full rounded-lg bg-[#171412] py-2.5 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Open Operations Desk
            </button>
          </div>
        ) : user ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <p>
              Signed in as <strong>{user.email}</strong> (Customer role). Ask Super Admin to
              invite this Google email as <strong>Manager</strong> or <strong>Staff</strong>, or
              switch Google accounts.
            </p>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full rounded-lg border border-amber-400 py-2 font-semibold"
            >
              Sign Out &amp; Switch Account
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
            <span>{loading ? 'Signing in...' : 'Sign In with Google'}</span>
          </button>
        )}

        {error && (
          <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};

type StaffTab = 'earnings' | 'entry' | 'bookings' | 'rooms' | 'customers' | 'reports';

export const StaffDashboardPage: React.FC = () => {
  const {
    user,
    branches,
    rooms,
    pgRooms,
    pricing,
    roomLocks,
    bookings,
    customers,
    checkins,
    checkouts,
    payments,
    expenses,
    dailyReports,
    opsLoading,
    navigate,
  } = useApp();

  const canSwitchBranches = user?.role === 'admin' || user?.branch_id === 'all';
  const [activeBranchId, setActiveBranchId] = useState<string>(
    user?.branch_id && user.branch_id !== 'all' && user.branch_id !== 'public'
      ? user.branch_id
      : DEFAULT_BRANCH_IDS.dhankawadi
  );

  useEffect(() => {
    if (user?.branch_id && user.branch_id !== 'all' && user.branch_id !== 'public') {
      setActiveBranchId(user.branch_id);
    }
  }, [user?.branch_id]);

  const activeBranch =
    branches.find((b) => b.id === activeBranchId) || branches[0];

  const [search, setSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'month'>('all');
  const [tab, setTab] = useState<StaffTab>('earnings');
  const [inspectBooking, setInspectBooking] = useState<Booking | null>(null);
  const [paymentModalBooking, setPaymentModalBooking] = useState<Booking | null>(null);
  const [checkoutModalBooking, setCheckoutModalBooking] = useState<Booking | null>(null);

  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const [submissionNonce, setSubmissionNonce] = useState(() =>
    `desk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );

  const [form, setForm] = useState({
    customer_name: '',
    mobile: '',
    email: '',
    aadhaar: '',
    address: '',
    booking_type: 'full_day' as BookingType,
    room_id: '',
    pg_room_id: 'pg-room-1',
    pg_bed_ids: [] as string[],
    check_in_date: today,
    check_in_time: '12:00',
    check_out_date: tomorrow,
    guests_count: 1,
    extra_beds_count: 0,
    payment_method: 'cash' as PaymentMethod,
    advance_paid: 0,
    payment_reference: '',
    staff_notes: '',
  });

  // Payment modal state
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Checkout modal state
  const [roomCondition, setRoomCondition] = useState<'clean' | 'needs_cleaning' | 'maintenance'>(
    'needs_cleaning'
  );
  const [checkoutNotes, setCheckoutNotes] = useState('');

  // Expense & Report state (Staff, Manager & Admin)
  const [expenseForm, setExpenseForm] = useState({
    category: 'Maintenance' as ExpenseRecord['category'],
    description: '',
    amount: 0,
    expense_date: today,
    payment_method: 'cash' as PaymentMethod,
  });
  const [reportDate, setReportDate] = useState(today);
  const [reportNotes, setReportNotes] = useState('');

  const matchesDateRange = (isoOrDate: string) => {
    const d = isoOrDate.slice(0, 10);
    if (dateFilter === 'today') return d === today;
    if (dateFilter === 'yesterday') return d === yesterday;
    if (dateFilter === 'month') return d.startsWith(monthPrefix);
    return true;
  };

  const branchRooms = useMemo(
    () => rooms.filter((r) => r.branch_id === activeBranch?.id),
    [rooms, activeBranch?.id]
  );
  const branchPgRooms = useMemo(
    () => pgRooms.filter((r) => r.branch_id === activeBranch?.id),
    [pgRooms, activeBranch?.id]
  );
  const branchPricing = useMemo(
    () => pricing.filter((p) => p.branch_id === activeBranch?.id),
    [pricing, activeBranch?.id]
  );
  const branchBookings = useMemo(
    () => bookings.filter((b) => b.branch_id === activeBranch?.id),
    [bookings, activeBranch?.id]
  );
  const branchPayments = useMemo(
    () => payments.filter((p) => p.branch_id === activeBranch?.id),
    [payments, activeBranch?.id]
  );
  const branchExpenses = useMemo(
    () => expenses.filter((e) => e.branch_id === activeBranch?.id),
    [expenses, activeBranch?.id]
  );
  const branchCustomers = useMemo(
    () => customers.filter((c) => c.branch_id === activeBranch?.id),
    [customers, activeBranch?.id]
  );
  const branchCheckins = useMemo(
    () => checkins.filter((c) => c.branch_id === activeBranch?.id),
    [checkins, activeBranch?.id]
  );
  const branchCheckouts = useMemo(
    () => checkouts.filter((c) => c.branch_id === activeBranch?.id),
    [checkouts, activeBranch?.id]
  );

  // Scoped earnings calculation for selected date window
  const scopedBookings = useMemo(
    () => branchBookings.filter((b) => matchesDateRange(b.created_at)),
    [branchBookings, dateFilter]
  );
  const scopedPayments = useMemo(
    () => branchPayments.filter((p) => matchesDateRange(p.paid_at)),
    [branchPayments, dateFilter]
  );
  const scopedExpenses = useMemo(
    () => branchExpenses.filter((e) => matchesDateRange(e.expense_date)),
    [branchExpenses, dateFilter]
  );

  const financial = useMemo(
    () =>
      calculateFinancialSummary({
        bookings: scopedBookings,
        payments: scopedPayments,
        refunds: [],
        expenses: scopedExpenses,
      }),
    [scopedBookings, scopedPayments, scopedExpenses]
  );

  const paymentDistData = useMemo(() => {
    return Object.entries(financial.paymentBreakdown)
      .filter(([, val]) => val > 0)
      .map(([method, val]) => ({
        name: method === 'oyo' ? 'OYO PAY' : method.toUpperCase(),
        value: val,
      }));
  }, [financial.paymentBreakdown]);

  const dailyEarningsChart = useMemo(() => {
    const map = new Map<string, { date: string; Collected: number; Expenses: number }>();
    for (const p of scopedPayments) {
      if (p.status !== 'paid' && p.status !== 'partially_paid') continue;
      const d = p.paid_at.slice(0, 10);
      const curr = map.get(d) || { date: d, Collected: 0, Expenses: 0 };
      curr.Collected += Number(p.amount || 0);
      map.set(d, curr);
    }
    for (const e of scopedExpenses) {
      const d = e.expense_date.slice(0, 10);
      const curr = map.get(d) || { date: d, Collected: 0, Expenses: 0 };
      curr.Expenses += Number(e.amount || 0);
      map.set(d, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);
  }, [scopedPayments, scopedExpenses]);

  // Sync default selected room for branch
  useEffect(() => {
    if (form.booking_type !== 'pg') {
      const valid = branchRooms.some((r) => r.id === form.room_id && r.status !== 'maintenance');
      if (!valid) {
        const firstFree = branchRooms.find((r) => r.status === 'available') || branchRooms[0];
        if (firstFree) setForm((prev) => ({ ...prev, room_id: firstFree.id }));
      }
    }
  }, [branchRooms, form.booking_type, form.room_id]);

  // Reset booking_type if branch has no PG
  useEffect(() => {
    if (activeBranch && !activeBranch.has_pg && form.booking_type === 'pg') {
      setForm((prev) => ({ ...prev, booking_type: 'full_day' }));
    }
  }, [activeBranch, form.booking_type]);

  const quote = useMemo(() => {
    try {
      const w = computeStayWindow({
        bookingType: form.booking_type,
        checkInDate: form.check_in_date,
        checkInTime: form.check_in_time,
        checkOutDate: form.check_out_date,
      });
      return calculateBookingQuote({
        bookingType: form.booking_type,
        pricingRules: branchPricing,
        nightsOrUnits: w.nightsOrUnits,
        selectedBedsCount: Math.max(1, form.pg_bed_ids.length),
        extraBedsCount: form.extra_beds_count,
      });
    } catch {
      return {
        subtotalAmount: 0,
        discountPercent: 10,
        discountAmount: 0,
        totalAmount: 0,
      };
    }
  }, [branchPricing, form]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return branchBookings;
    return branchBookings.filter(
      (b) =>
        b.booking_code.toLowerCase().includes(q) ||
        (b.customer_name || '').toLowerCase().includes(q) ||
        (b.customer_mobile || '').includes(q) ||
        (b.room_number || '').toLowerCase().includes(q)
    );
  }, [branchBookings, search]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return branchCustomers;
    return branchCustomers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.aadhaar_masked || '').toLowerCase().includes(q)
    );
  }, [branchCustomers, customerSearch]);

  if (!user || (user.role !== 'staff' && user.role !== 'manager' && user.role !== 'admin')) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Authorized Manager or Staff sign-in required.
        </p>
        <button
          type="button"
          onClick={() => navigate('staff-login')}
          className="mt-4 rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          Go to Manager / Staff Sign In
        </button>
      </div>
    );
  }

  if (opsLoading && branchBookings.length === 0 && branchRooms.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="h-48 animate-pulse rounded-2xl bg-stone-200 dark:bg-stone-800" />
      </div>
    );
  }

  const isManagerOrAdmin = user.role === 'manager' || user.role === 'admin';
  const occupiedRooms = branchRooms.filter((r) => r.status === 'occupied').length;
  const availableRooms = branchRooms.filter((r) => r.status === 'available').length;
  const todayBookingsCount = branchBookings.filter((b) =>
    b.created_at.startsWith(today)
  ).length;

  const exportCsvFinancials = () => {
    const rows = [
      ['Payment ID', 'Booking ID', 'Branch', 'Amount (INR)', 'Method', 'Reference', 'Status', 'Date'],
      ...scopedPayments.map((p) => [
        p.id,
        p.booking_code || p.booking_id,
        activeBranch?.slug || p.branch_id,
        String(p.amount),
        p.method.toUpperCase(),
        p.reference_no || '',
        p.status,
        p.paid_at,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blossom-inn-${activeBranch?.slug || 'branch'}-earnings-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStaffBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBranch) return;
    setSubmitErr(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      const selectedRoomObj = branchRooms.find((r) => r.id === form.room_id);
      let pgRoomObj = null;
      let pgBedCodes: string[] = [];
      if (form.booking_type === 'pg' && form.pg_bed_ids.length > 0) {
        for (const pg of branchPgRooms) {
          const found = (pg.beds || []).find((b) => b.id === form.pg_bed_ids[0]);
          if (found) {
            pgRoomObj = pg;
            pgBedCodes = [found.bed_code];
            break;
          }
        }
      }

      const created = await createBookingAtomic({
        actor: user,
        branchId: activeBranch.id,
        customerName: form.customer_name,
        mobile: form.mobile,
        email: form.email,
        address: form.address,
        aadhaar: form.aadhaar,
        bookingType: form.booking_type,
        roomId: form.booking_type === 'pg' ? null : form.room_id,
        roomNumber: form.booking_type === 'pg' ? null : selectedRoomObj?.room_number || null,
        pgRoomId: form.booking_type === 'pg' ? pgRoomObj?.id || form.pg_room_id : null,
        pgRoomNumber: form.booking_type === 'pg' ? pgRoomObj?.room_number || 'PG-1' : null,
        pgBedIds: form.booking_type === 'pg' ? form.pg_bed_ids : [],
        pgBedCodes: form.booking_type === 'pg' ? pgBedCodes : [],
        checkInDate: form.check_in_date,
        checkInTime: form.check_in_time,
        checkOutDate: form.check_out_date,
        guestsCount: form.guests_count,
        extraBedsCount: form.extra_beds_count,
        paymentMethod: form.payment_method,
        advancePaid: form.advance_paid,
        paymentReference: form.payment_reference,
        staffNotes: form.staff_notes,
        source: user.role === 'admin' ? 'admin' : 'staff_desk',
        pricingRules: pricing,
        existingRoomLocks: roomLocks,
        submissionNonce,
      });

      setSubmissionNonce(`desk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      setSubmitSuccess(`Booking ${created.booking_code} synced in Cloud Firestore.`);
      setForm({
        ...form,
        customer_name: '',
        mobile: '',
        email: '',
        aadhaar: '',
        address: '',
        advance_paid: 0,
        payment_reference: '',
        staff_notes: '',
      });
    } catch (err) {
      setSubmitErr(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckIn = async (b: Booking) => {
    setSubmitErr(null);
    setSubmitSuccess(null);
    try {
      await performCheckInAtomic({ booking: b, idVerified: true, actor: user });
      setSubmitSuccess(`Checked in ${b.customer_short_name || b.customer_name} (${b.booking_code}).`);
    } catch (err) {
      setSubmitErr(formatReadableError(err));
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalBooking) return;
    setSubmitErr(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await recordPaymentAtomic({
        booking: paymentModalBooking,
        amount: payAmount,
        method: payMethod,
        referenceNo: payRef,
        notes: payNotes,
        actor: user,
        submissionSalt: `${paymentModalBooking.id}_${Date.now()}`,
      });
      setSubmitSuccess(
        `Payment of ${formatINR(payAmount)} (${payMethod.toUpperCase()}) recorded for ${
          paymentModalBooking.booking_code
        }.`
      );
      setPaymentModalBooking(null);
      setPayRef('');
      setPayNotes('');
    } catch (err) {
      setSubmitErr(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCheckOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutModalBooking) return;
    setSubmitErr(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await performCheckOutAtomic({
        booking: checkoutModalBooking,
        roomCondition,
        notes: checkoutNotes,
        actor: user,
      });
      setSubmitSuccess(`Checked out ${checkoutModalBooking.booking_code} and updated room status.`);
      setCheckoutModalBooking(null);
      setCheckoutNotes('');
    } catch (err) {
      setSubmitErr(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBranch) return;
    setSubmitErr(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await createExpenseRecord({
        branchId: activeBranch.id,
        category: expenseForm.category,
        description: expenseForm.description,
        amount: expenseForm.amount,
        expenseDate: expenseForm.expense_date,
        paymentMethod: expenseForm.payment_method,
        actor: user,
      });
      setExpenseForm({ ...expenseForm, description: '', amount: 0 });
      setSubmitSuccess('Branch expense recorded in Cloud Firestore.');
    } catch (err) {
      setSubmitErr(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateDailyReport = async () => {
    if (!activeBranch) return;
    setSubmitErr(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      const rep = await generateAndSaveDailyReport({
        branch: activeBranch,
        reportDate,
        bookings,
        checkins,
        checkouts,
        payments,
        expenses,
        notes: reportNotes,
        actor: user,
      });
      setSubmitSuccess(
        `Daily report saved for ${activeBranch.slug} (${rep.report_date}): Collected ${formatINR(
          rep.total_collected
        )}, Net ${formatINR(rep.net_profit)}.`
      );
      setReportNotes('');
    } catch (err) {
      setSubmitErr(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Staff / Manager Identity Bar */}
      <div className="no-print flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-900">
        <div>
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Assigned Branch · {activeBranch?.name}
          </p>
          <h1 className="mt-0.5 font-display text-3xl font-semibold">
            {user.role === 'manager' ? 'Manager Desk' : 'Staff Desk'} — {user.full_name}
          </h1>
          <p className="mt-1 font-mono-tabular text-xs text-stone-500">
            Role: {user.role.toUpperCase()} · ID: {user.staff_code || 'DESK-001'} · Live Firestore Sync
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canSwitchBranches && (
            <select
              value={activeBranch?.id || ''}
              onChange={(e) => setActiveBranchId(e.target.value)}
              aria-label="Select branch"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.slug === 'nahre' ? 'Nahre (Nare) Branch' : 'Dhankawadi Branch'}
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
            <Lock className="h-3.5 w-3.5 text-[#C59B43]" />
            <span>
              {isManagerOrAdmin ? 'Manager & Analytics Active' : 'Staff Operations & Earnings'}
            </span>
          </div>
        </div>
      </div>

      {/* Live Operational & Earning KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs text-stone-500">Available Rooms</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {availableRooms}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs text-stone-500">Occupied Rooms</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold">{occupiedRooms}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs text-stone-500">Today&apos;s Bookings</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold">{todayBookingsCount}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs text-stone-500">Collected Revenue</p>
          <p className="mt-1 font-mono-tabular text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatINR(financial.netCollectedRevenue)}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs text-stone-500">Outstanding Due</p>
          <p className="mt-1 font-mono-tabular text-xl font-bold text-amber-700 dark:text-amber-400">
            {formatINR(financial.outstandingAmount)}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-xs text-stone-500">Net Profit</p>
          <p className="mt-1 font-mono-tabular text-xl font-bold text-[#9A7426] dark:text-[#C59B43]">
            {formatINR(financial.netOperatingProfit)}
          </p>
        </div>
      </div>

      {/* Feedback Banners */}
      {submitErr && (
        <div className="no-print flex items-center gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{submitErr}</span>
        </div>
      )}
      {submitSuccess && (
        <div className="no-print flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{submitSuccess}</span>
        </div>
      )}

      {/* Responsive All-Topics Tab Bar */}
      <div className="no-print grid grid-cols-2 gap-1.5 rounded-xl bg-stone-200/70 p-1 sm:grid-cols-3 lg:flex lg:flex-wrap dark:bg-stone-800">
        {[
          {
            id: 'earnings',
            mobileLabel: 'Earnings & Charts',
            label: 'Analytics & Earnings',
            icon: BarChart3,
          },
          {
            id: 'entry',
            mobileLabel: 'New Entry',
            label: 'New Customer & Booking',
            icon: UserPlus,
          },
          {
            id: 'bookings',
            mobileLabel: 'Check-In / Pay',
            label: 'Check-In, Payments & Logs',
            icon: Eye,
          },
          {
            id: 'rooms',
            mobileLabel: 'Rooms & PG',
            label: 'Rooms & PG Grid',
            icon: BedDouble,
          },
          {
            id: 'customers',
            mobileLabel: 'Customers',
            label: 'Guest Directory',
            icon: Users,
          },
          {
            id: 'reports',
            mobileLabel: 'Expenses / Report',
            label: 'Expenses & Daily Reports',
            icon: FileBarChart2,
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as StaffTab)}
            className={`flex lg:flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 sm:px-3 text-xs font-semibold whitespace-nowrap transition ${
              tab === item.id
                ? 'bg-white text-stone-950 shadow-sm dark:bg-stone-900 dark:text-stone-50'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-400'
            }`}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">{item.mobileLabel}</span>
            <span className="hidden sm:inline">{item.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: ANALYTICS, EARNINGS & PAYMENT LEDGER */}
      {tab === 'earnings' && (
        <div className="space-y-6">
          <div className="no-print flex flex-col justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-900">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Branch Earnings &amp; Payment Breakdown
              </h2>
              <p className="text-xs text-stone-500">
                Real-time collections, outstanding balances, expenses, and net earnings for{' '}
                {activeBranch?.name}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as typeof dateFilter)}
                aria-label="Filter earnings period"
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="month">This Month</option>
              </select>
              <button
                type="button"
                onClick={exportCsvFinancials}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#171412] px-3.5 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-semibold dark:border-stone-700"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Sheet</span>
              </button>
            </div>
          </div>

          {/* Payment Method Breakdown Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Cash Collected', val: financial.paymentBreakdown.cash },
              { label: 'UPI Collected', val: financial.paymentBreakdown.upi },
              { label: 'OYO Pay', val: financial.paymentBreakdown.oyo },
              {
                label: 'Other / Online',
                val: financial.paymentBreakdown.other + financial.paymentBreakdown.online,
              },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
              >
                <p className="text-xs text-stone-500">{m.label}</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold">{formatINR(m.val)}</p>
              </div>
            ))}
          </div>

          {/* Revenue vs Expenses + Payment Distribution Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 lg:col-span-7 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-display text-xl font-semibold">
                Collection vs. Expenses Trend
              </h3>
              <div className="mt-4 h-72 w-full">
                {dailyEarningsChart.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-stone-500">
                    No collections or expenses recorded in this period yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={dailyEarningsChart}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="date" />
                      <YAxis width={64} tickFormatter={(v) => `₹${v}`} />
                      <Tooltip formatter={(val) => formatINR(Number(val || 0))} />
                      <Bar
                        dataKey="Collected"
                        fill="#C59B43"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="Expenses"
                        fill="#44403C"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 lg:col-span-5 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-display text-xl font-semibold">
                Payment Mode Distribution
              </h3>
              <div className="mt-4 h-72 w-full">
                {paymentDistData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-stone-500">
                    No recorded payments in this period yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentDistData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={82}
                        isAnimationActive={false}
                        label={({ name, value }) => `${name}: ₹${value}`}
                      >
                        {paymentDistData.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => formatINR(Number(val || 0))} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Payment Transactions Ledger */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold">
                Payment Transactions Ledger ({scopedPayments.length})
              </h3>
              <span className="font-mono-tabular text-xs font-semibold text-stone-500">
                Expenses: {formatINR(financial.totalExpenses)}
              </span>
            </div>

            {scopedPayments.length === 0 ? (
              <p className="text-xs text-stone-500">No payments recorded for this period yet.</p>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="space-y-2 sm:hidden">
                  {scopedPayments.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-stone-100 p-3 text-xs dark:border-stone-800"
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="font-mono-tabular">{p.booking_code || p.booking_id}</span>
                        <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                      <p className="mt-1 text-stone-500">
                        {p.method === 'oyo' ? 'OYO Pay' : p.method.toUpperCase()} ·{' '}
                        {p.paid_at.slice(0, 10)} {p.reference_no ? `· Ref ${p.reference_no}` : ''}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-stone-200 text-xs text-stone-500 dark:border-stone-800">
                      <tr>
                        <th className="py-2 pr-3">Booking</th>
                        <th className="py-2 pr-3">Mode</th>
                        <th className="py-2 pr-3">UTR / Reference</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {scopedPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3 font-mono-tabular font-semibold">
                            {p.booking_code || p.booking_id}
                          </td>
                          <td className="py-2.5 pr-3 text-xs uppercase font-semibold">
                            {p.method === 'oyo' ? 'OYO Pay' : p.method}
                          </td>
                          <td className="py-2.5 pr-3 font-mono-tabular text-xs text-stone-500">
                            {p.reference_no || '—'}
                          </td>
                          <td className="py-2.5 pr-3 font-mono-tabular text-xs text-stone-500">
                            {p.paid_at.slice(0, 10)}
                          </td>
                          <td className="py-2.5 text-right font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatINR(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Walk-In / Desk Customer Entry Form */}
      {tab === 'entry' && (
        <form
          onSubmit={handleStaffBookingSubmit}
          className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 space-y-6 dark:border-stone-800 dark:bg-stone-900"
        >
          <div>
            <h2 className="font-display text-2xl font-semibold">
              Walk-In / Desk Customer Entry
            </h2>
            <p className="text-xs text-stone-500">
              Creates a customer profile, atomic room lock, booking, and initial payment ledger for{' '}
              {activeBranch?.name}.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Full Name *</label>
              <input
                required
                type="text"
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Mobile Number *</label>
              <input
                required
                type="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Email (Optional)</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Aadhaar (12 digits; stored masked)
              </label>
              <input
                type="text"
                value={form.aadhaar}
                onChange={(e) => setForm({ ...form, aadhaar: e.target.value })}
                placeholder="12 digits (optional)"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">Residential Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-stone-100 pt-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-stone-800">
            <div>
              <label className="block text-xs font-medium">Booking Type</label>
              <select
                value={form.booking_type}
                onChange={(e) =>
                  setForm({ ...form, booking_type: e.target.value as BookingType })
                }
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="full_day">Full-Day Stay</option>
                <option value="three_hour">Three-Hour Stay</option>
                {activeBranch?.has_pg && <option value="pg">PG Bed Stay</option>}
              </select>
            </div>

            {form.booking_type !== 'pg' ? (
              <div>
                <label className="block text-xs font-medium">Room Number</label>
                <select
                  value={form.room_id}
                  onChange={(e) => setForm({ ...form, room_id: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                >
                  {branchRooms
                    .filter((r) => r.status !== 'maintenance')
                    .map((r) => {
                      let locked = false;
                      try {
                        const w = computeStayWindow({
                          bookingType: form.booking_type,
                          checkInDate: form.check_in_date,
                          checkInTime: form.check_in_time,
                          checkOutDate: form.check_out_date,
                        });
                        locked = hasRoomLockCollision(r.id, w.checkInAt, w.checkOutAt, roomLocks);
                      } catch {
                        // ignore
                      }
                      return (
                        <option key={r.id} value={r.id} disabled={locked}>
                          Room {r.room_number} ({locked ? 'Locked' : r.status})
                        </option>
                      );
                    })}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium">PG Room &amp; Bed</label>
                <select
                  value={form.pg_bed_ids[0] || ''}
                  onChange={(e) =>
                    setForm({ ...form, pg_bed_ids: e.target.value ? [e.target.value] : [] })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="">Select PG Bed...</option>
                  {branchPgRooms.flatMap((pg) =>
                    (pg.beds || []).map((bed) => (
                      <option key={bed.id} value={bed.id}>
                        {pg.room_number} · {bed.bed_code} ({bed.status})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium">Check-In Date</label>
              <input
                required
                type="date"
                value={form.check_in_date}
                onChange={(e) => setForm({ ...form, check_in_date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            {form.booking_type === 'three_hour' ? (
              <div>
                <label className="block text-xs font-medium">Start Time</label>
                <input
                  required
                  type="time"
                  value={form.check_in_time}
                  onChange={(e) => setForm({ ...form, check_in_time: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium">Check-Out Date</label>
                <input
                  required
                  type="date"
                  min={form.check_in_date}
                  value={form.check_out_date}
                  onChange={(e) => setForm({ ...form, check_out_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-stone-100 pt-5 sm:grid-cols-2 lg:grid-cols-5 dark:border-stone-800">
            <div>
              <label className="block text-xs font-medium">Payment Mode</label>
              <select
                value={form.payment_method}
                onChange={(e) =>
                  setForm({ ...form, payment_method: e.target.value as PaymentMethod })
                }
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="oyo">OYO Pay</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Total Tariff (10% Coupon Applied)</label>
              <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#9A7426] dark:text-[#C59B43]">
                {formatINR(quote.totalAmount)}
              </p>
              {quote.discountAmount > 0 && (
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  BLOSSOM10: -{formatINR(quote.discountAmount)} ({quote.discountPercent}% OFF)
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium">Advance Collected (₹)</label>
              <input
                type="number"
                min={0}
                max={quote.totalAmount}
                value={form.advance_paid}
                onChange={(e) =>
                  setForm({ ...form, advance_paid: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">UTR / OYO Ref (Optional)</label>
              <input
                type="text"
                value={form.payment_reference}
                onChange={(e) => setForm({ ...form, payment_reference: e.target.value })}
                placeholder="Ref ID"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Remaining Balance</label>
              <p className="mt-2 font-mono-tabular text-lg font-semibold">
                {formatINR(Math.max(0, quote.totalAmount - form.advance_paid))}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Special Notes</label>
            <input
              type="text"
              value={form.staff_notes}
              onChange={(e) => setForm({ ...form, staff_notes: e.target.value })}
              placeholder="Optional check-in notes..."
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#171412] px-6 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-[#C59B43] dark:text-stone-950"
          >
            <PlusCircle className="h-4 w-4" />
            <span>{submitting ? 'Recording...' : 'Submit Customer & Booking'}</span>
          </button>
        </form>
      )}

      {/* TAB 3: Check-In, Payments & Branch Records */}
      {tab === 'bookings' && (
        <div className="space-y-6">
          <div className="relative">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer mobile, booking ID, or room number..."
              className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm dark:border-stone-700 dark:bg-stone-900"
            />
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 sm:hidden">
            {filteredBookings.map((b) => (
              <div
                key={b.id}
                className="rounded-xl border border-stone-200 bg-white p-4 space-y-2.5 dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-sm font-bold">{b.booking_code}</span>
                  <span className="text-xs font-semibold capitalize text-[#9A7426] dark:text-[#C59B43]">
                    {b.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-sm font-medium">{b.customer_short_name || b.customer_name}</p>
                <p className="font-mono-tabular text-xs text-stone-500">
                  {b.room_number ? `Room ${b.room_number}` : b.pg_room_number} · Paid{' '}
                  {formatINR(b.paid_amount)} / {formatINR(b.total_amount)}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {b.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => handleCheckIn(b)}
                      className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Check In
                    </button>
                  )}
                  {b.status === 'checked_in' && (
                    <button
                      type="button"
                      onClick={() => setCheckoutModalBooking(b)}
                      className="rounded-md bg-[#9A7426] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Check Out
                    </button>
                  )}
                  {b.remaining_amount > 0 &&
                    b.status !== 'cancelled' &&
                    b.status !== 'no_show' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentModalBooking(b);
                          setPayAmount(b.remaining_amount);
                          setPayMethod('cash');
                        }}
                        className="rounded-md border border-stone-300 px-3 py-1.5 text-xs font-semibold dark:border-stone-700"
                      >
                        Collect ₹
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setInspectBooking(b)}
                    className="ml-auto text-xs font-semibold text-stone-600 underline dark:text-stone-300"
                  >
                    Details
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-950">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Guest</th>
                  <th className="px-4 py-3">Room / Bed</th>
                  <th className="px-4 py-3">Total / Paid</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Operations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {filteredBookings.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono-tabular font-semibold">
                      {b.booking_code}
                    </td>
                    <td className="px-4 py-3">{b.customer_short_name || b.customer_name}</td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {b.room_number ? `Room ${b.room_number}` : b.pg_room_number}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {formatINR(b.total_amount)} / {formatINR(b.paid_amount)}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize">
                      {b.status.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {b.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => handleCheckIn(b)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          <span>Check In</span>
                        </button>
                      )}
                      {b.status === 'checked_in' && (
                        <button
                          type="button"
                          onClick={() => setCheckoutModalBooking(b)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A7426] hover:underline dark:text-[#C59B43]"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Check Out</span>
                        </button>
                      )}
                      {b.remaining_amount > 0 &&
                        b.status !== 'cancelled' &&
                        b.status !== 'no_show' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentModalBooking(b);
                              setPayAmount(b.remaining_amount);
                              setPayMethod('cash');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 hover:underline dark:text-stone-200"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Collect</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setInspectBooking(b)}
                        className="text-xs font-semibold text-stone-500 hover:underline"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Recent Check-In & Check-Out Audit Logs */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-display text-xl font-semibold">
                Recent Check-Ins ({branchCheckins.length})
              </h3>
              {branchCheckins.length === 0 ? (
                <p className="text-xs text-stone-500">No check-ins recorded yet.</p>
              ) : (
                <div className="divide-y divide-stone-100 text-xs dark:divide-stone-800">
                  {branchCheckins.slice(0, 8).map((c) => (
                    <div key={c.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-semibold">
                          {c.customer_name} · {c.room_number ? `Room ${c.room_number}` : 'PG'}
                        </p>
                        <p className="text-stone-500">
                          {c.booking_code} · By {c.checked_in_by_name}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-stone-500">
                        {c.created_at.slice(0, 10)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-display text-xl font-semibold">
                Recent Check-Outs ({branchCheckouts.length})
              </h3>
              {branchCheckouts.length === 0 ? (
                <p className="text-xs text-stone-500">No check-outs recorded yet.</p>
              ) : (
                <div className="divide-y divide-stone-100 text-xs dark:divide-stone-800">
                  {branchCheckouts.slice(0, 8).map((c) => (
                    <div key={c.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-semibold">
                          {c.customer_name} · {c.room_number ? `Room ${c.room_number}` : 'PG'}
                        </p>
                        <p className="text-stone-500">
                          {c.booking_code} · {c.room_condition.replace('_', ' ')}
                        </p>
                      </div>
                      <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatINR(c.final_settled_amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Branch Rooms & PG Wing Grid */}
      {tab === 'rooms' && (
        <div className="space-y-8">
          <div>
            <h2 className="font-display text-2xl font-semibold">
              Standard Rooms ({branchRooms.length})
            </h2>
            <p className="text-xs text-stone-500">
              Update live housekeeping and occupancy status across {activeBranch?.name}.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {branchRooms.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-xl border p-3 space-y-2 text-center ${
                    r.status === 'available'
                      ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20'
                      : r.status === 'occupied'
                      ? 'border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20'
                      : 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900'
                  }`}
                >
                  <p className="font-mono-tabular text-base font-bold">Room {r.room_number}</p>
                  <select
                    value={r.status}
                    aria-label={`Status for Room ${r.room_number}`}
                    onChange={(e) =>
                      updateRoomStatusInFirestore(r.id, e.target.value as RoomStatus).catch((err) =>
                        setSubmitErr(formatReadableError(err))
                      )
                    }
                    className="w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs capitalize dark:border-stone-700 dark:bg-stone-950"
                  >
                    <option value="available">Available</option>
                    <option value="occupied">Occupied</option>
                    <option value="reserved">Reserved</option>
                    <option value="cleaning">Cleaning</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {branchPgRooms.length > 0 && (
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Nahre PG Wing ({branchPgRooms.length} Rooms · Individual Beds)
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {branchPgRooms.map((pg) => (
                  <div
                    key={pg.id}
                    className="rounded-xl border border-stone-200 bg-white p-4 space-y-3 dark:border-stone-800 dark:bg-stone-900"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-base font-bold">
                        {pg.room_number}
                      </span>
                      <span className="text-xs text-stone-500">
                        {pg.extra_beds_enabled ? 'Extra Beds Enabled' : 'Standard Only'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {(pg.beds || []).map((bed) => (
                        <div
                          key={bed.id}
                          className={`rounded-lg border px-2 py-1.5 text-center ${
                            bed.status === 'available'
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                              : 'border-stone-200 bg-stone-100 text-stone-500 dark:border-stone-800 dark:bg-stone-800'
                          }`}
                        >
                          <p className="font-semibold">{bed.bed_code}</p>
                          <p className="capitalize">{bed.status}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Branch Customer Directory */}
      {tab === 'customers' && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search branch guests by name, mobile, email, or Aadhaar..."
              className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm dark:border-stone-700 dark:bg-stone-900"
            />
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 sm:hidden">
            {filteredCustomers.map((c) => {
              const staysCount = branchBookings.filter((b) => b.customer_id === c.id).length;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-stone-200 bg-white p-4 space-y-1.5 text-xs dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold">{c.full_name}</p>
                    <span className="font-mono-tabular text-stone-500">{staysCount} stays</span>
                  </div>
                  <p className="font-mono-tabular text-stone-600 dark:text-stone-400">
                    {c.mobile} {c.aadhaar_masked ? `· ${c.aadhaar_masked}` : ''}
                  </p>
                  {c.address && <p className="text-stone-500">{c.address}</p>}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-950">
                <tr>
                  <th className="px-4 py-3">Guest Name</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Aadhaar (Masked)</th>
                  <th className="px-4 py-3">Address</th>
                  <th className="px-4 py-3 text-right">Bookings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {filteredCustomers.map((c) => {
                  const staysCount = branchBookings.filter((b) => b.customer_id === c.id).length;
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{c.full_name}</p>
                        {c.email && <p className="text-xs text-stone-500">{c.email}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs">{c.mobile}</td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-stone-500">
                        {c.aadhaar_masked || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-500">{c.address || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                        {staysCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: Expenses & Daily Reports (Staff, Manager & Admin) */}
      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleCreateExpense}
              className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4 dark:border-stone-800 dark:bg-stone-900"
            >
              <h2 className="font-display text-2xl font-semibold">Record Branch Expense</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={expenseForm.category}
                  onChange={(e) =>
                    setExpenseForm({
                      ...expenseForm,
                      category: e.target.value as ExpenseRecord['category'],
                    })
                  }
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                >
                  {[
                    'Salaries',
                    'Electricity',
                    'Rent',
                    'Maintenance',
                    'Cleaning',
                    'Internet',
                    'Laundry',
                    'Repairs',
                    'Marketing',
                    'Other',
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={expenseForm.payment_method}
                  onChange={(e) =>
                    setExpenseForm({
                      ...expenseForm,
                      payment_method: e.target.value as PaymentMethod,
                    })
                  }
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="other">Other</option>
                </select>
                <input
                  required
                  type="text"
                  placeholder="Expense description"
                  value={expenseForm.description}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, description: e.target.value })
                  }
                  className="sm:col-span-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                />
                <input
                  required
                  type="number"
                  min={1}
                  placeholder="Amount (₹)"
                  value={expenseForm.amount || ''}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, amount: Number(e.target.value) })
                  }
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                />
                <input
                  required
                  type="date"
                  value={expenseForm.expense_date}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, expense_date: e.target.value })
                  }
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                Save Expense
              </button>
            </form>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4 dark:border-stone-800 dark:bg-stone-900">
              <h2 className="font-display text-2xl font-semibold">Generate Daily Report</h2>
              <p className="text-xs text-stone-500">
                Aggregates Cash, UPI, OYO Pay, Other collections, Check-ins, Check-outs, and
                Expenses for {activeBranch?.name}.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                />
                <input
                  type="text"
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Shift handover notes (optional)"
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleGenerateDailyReport}
                className="rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                Save Daily Report to Firestore
              </button>
            </div>
          </div>

          {/* Branch Expenses Ledger */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-xl font-semibold">
              Branch Expense Ledger ({branchExpenses.length})
            </h3>
            {branchExpenses.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">No expenses recorded for this branch yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-stone-100 text-xs dark:divide-stone-800">
                {branchExpenses.map((e) => (
                  <div
                    key={e.id}
                    className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold">
                        {e.category} — {e.description}
                      </p>
                      <p className="text-stone-500">
                        {e.expense_date} · {e.payment_method.toUpperCase()}
                        {e.recorded_by_name ? ` · By ${e.recorded_by_name}` : ''}
                      </p>
                    </div>
                    <p className="font-mono-tabular font-bold text-stone-900 dark:text-stone-100">
                      {formatINR(e.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Saved Daily Closeout Reports */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-xl font-semibold">Saved Daily Reports</h3>
            <div className="mt-3 divide-y divide-stone-100 text-xs dark:divide-stone-800">
              {dailyReports
                .filter((r) => r.branch_id === activeBranch?.id)
                .map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-mono-tabular font-semibold">
                        {r.report_date} · {r.total_bookings} Bookings · {r.total_checkins}{' '}
                        Check-ins · {r.total_checkouts} Check-outs
                      </p>
                      <p className="text-stone-500">
                        Cash {formatINR(r.cash_total)} · UPI {formatINR(r.upi_total)} · OYO{' '}
                        {formatINR(r.oyo_total)} · Other {formatINR(r.other_total)}
                      </p>
                    </div>
                    <div className="font-mono-tabular text-right">
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Collected: {formatINR(r.total_collected)}
                      </p>
                      <p className="text-stone-500">
                        Expenses: {formatINR(r.total_expenses)} · Net: {formatINR(r.net_profit)}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Payment Collection Modal */}
      {paymentModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmPayment}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <h3 className="font-display text-2xl font-semibold">
              Collect Payment · {paymentModalBooking.booking_code}
            </h3>
            <p className="text-xs text-stone-500">
              Remaining Balance: {formatINR(paymentModalBooking.remaining_amount)}
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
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
                  max={paymentModalBooking.remaining_amount}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">UTR / Reference No.</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional reference to block duplicates"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-lg bg-[#171412] py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                {submitting ? 'Saving...' : 'Confirm Payment'}
              </button>
              <button
                type="button"
                onClick={() => setPaymentModalBooking(null)}
                className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm dark:border-stone-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Check-Out Modal */}
      {checkoutModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmCheckOut}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <h3 className="font-display text-2xl font-semibold">
              Check Out · {checkoutModalBooking.booking_code}
            </h3>
            <p className="text-xs text-stone-500">
              Room {checkoutModalBooking.room_number || checkoutModalBooking.pg_room_number} ·
              Settled: {formatINR(checkoutModalBooking.paid_amount)}
            </p>
            <div>
              <label className="block text-xs font-medium">Post-Checkout Room Status</label>
              <select
                value={roomCondition}
                onChange={(e) =>
                  setRoomCondition(
                    e.target.value as 'clean' | 'needs_cleaning' | 'maintenance'
                  )
                }
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="clean">Ready / Available Now</option>
                <option value="needs_cleaning">Needs Housekeeping (Cleaning)</option>
                <option value="maintenance">Maintenance Required</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Checkout Remarks</label>
              <input
                type="text"
                value={checkoutNotes}
                onChange={(e) => setCheckoutNotes(e.target.value)}
                placeholder="Key returned, room inspected..."
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-lg bg-[#171412] py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                {submitting ? 'Completing...' : 'Complete Check-Out'}
              </button>
              <button
                type="button"
                onClick={() => setCheckoutModalBooking(null)}
                className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm dark:border-stone-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Read-Only Inspection Modal */}
      {inspectBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3 dark:border-stone-800">
              <div>
                <p className="text-xs text-stone-500">Guest Booking Record</p>
                <h3 className="font-mono-tabular text-xl font-bold">
                  {inspectBooking.booking_code}
                </h3>
              </div>
              <Lock className="h-4 w-4 text-stone-400" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-stone-500">Full Name</p>
                <p className="font-semibold">{inspectBooking.customer_name}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Mobile</p>
                <p className="font-mono-tabular">{inspectBooking.customer_mobile}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Room / PG</p>
                <p className="font-mono-tabular">
                  {inspectBooking.room_number || inspectBooking.pg_room_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Aadhaar (Masked)</p>
                <p className="font-mono-tabular">
                  {customers.find((c) => c.id === inspectBooking.customer_id)
                    ?.aadhaar_masked || 'Not collected'}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Payment Mode</p>
                <p className="font-semibold uppercase">{inspectBooking.payment_method}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Paid / Total</p>
                <p className="font-mono-tabular font-semibold">
                  {formatINR(inspectBooking.paid_amount)} / {formatINR(inspectBooking.total_amount)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInspectBooking(null)}
              className="w-full rounded-lg bg-[#171412] py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
