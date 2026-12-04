import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BedDouble,
  Building2,
  Database,
  Download,
  FileBarChart2,
  IndianRupee,
  Printer,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserCheck,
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
  BOOTSTRAPPED_ADMIN_EMAIL,
  cancelBookingAtomic,
  createExpenseRecord,
  createRoomInFirestore,
  createStaffOrManagerInvite,
  deleteStaffInvite,
  ensureInitialFirestoreSeed,
  generateAndSaveDailyReport,
  performCheckInAtomic,
  performCheckOutAtomic,
  recordPaymentAtomic,
  togglePgExtraBedsInFirestore,
  toggleStaffInviteActive,
  updateBranchInFirestore,
  updatePricingInFirestore,
  updateRoomStatusInFirestore,
  updateSiteSettingsInFirestore,
  updateUserRoleOrActive,
} from '../services/firestoreLodge';
import {
  calculateFinancialSummary,
  DEFAULT_BRANCH_IDS,
  formatINR,
} from '../utils/bookingRules';
import type {
  Booking,
  ExpenseRecord,
  PaymentMethod,
  PricingRule,
  RoomStatus,
  UserRole,
} from '../types/lodge';

export const AdminLoginPage: React.FC = () => {
  const { user, signInWithGoogle, logout, navigate } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setErr(null);
    setLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (profile.role === 'admin') navigate('admin-dashboard');
      else if (profile.role === 'manager' || profile.role === 'staff') navigate('staff-dashboard');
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
          <div className="flex items-center gap-2 text-[#9A7426] dark:text-[#C59B43]">
            <ShieldCheck className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-widest">
              Super Admin Control
            </span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold">Admin Sign In</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
            Authenticate with your authorized Super Admin Google account (
            <span className="font-mono-tabular">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) to manage
            branches, rooms, pricing, staff &amp; managers, and financials.
          </p>
        </div>

        {user?.role === 'admin' ? (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Authenticated as Super Admin ({user.email})
            </p>
            <button
              type="button"
              onClick={() => navigate('admin-dashboard')}
              className="w-full rounded-lg bg-[#171412] py-2.5 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Open Admin Dashboard
            </button>
          </div>
        ) : user ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <p>
              Currently signed in as <strong>{user.email}</strong> ({user.role}). Super Admin
              permissions are restricted to authorized Admin accounts.
            </p>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full rounded-lg border border-amber-400 py-2 font-semibold"
            >
              Sign Out &amp; Switch Google Account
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
            <span>{loading ? 'Verifying Admin...' : 'Sign In with Google'}</span>
          </button>
        )}

        {err && (
          <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {err}
          </p>
        )}
      </div>
    </div>
  );
};

type AdminSection =
  | 'analytics'
  | 'bookings'
  | 'rooms'
  | 'pricing'
  | 'staff'
  | 'financials'
  | 'reports'
  | 'website'
  | 'logs';

export const AdminDashboardPage: React.FC = () => {
  const {
    user,
    system,
    branches,
    rooms,
    pgRooms,
    pricing,
    priceHistory,
    customers,
    bookings,
    checkins,
    checkouts,
    payments,
    expenses,
    dailyReports,
    users,
    staffInvites,
    settings,
    opsLoading,
    navigate,
  } = useApp();

  const [section, setSection] = useState<AdminSection>('analytics');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Payment modal inside Admin Bookings
  const [payTarget, setPayTarget] = useState<Booking | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');

  // Pricing edits
  const [priceEdit, setPriceEdit] = useState<Record<string, string>>({});
  const [priceReason, setPriceReason] = useState('Seasonal rate adjustment');

  useEffect(() => {
    const map: Record<string, string> = {};
    for (const p of pricing) map[p.id] = String(p.amount);
    setPriceEdit(map);
  }, [pricing]);

  // Add Room form
  const [newRoom, setNewRoom] = useState({
    branch_id: DEFAULT_BRANCH_IDS.dhankawadi as string,
    room_number: '',
    floor: 1,
    room_type: 'Deluxe AC Room',
    is_ac: true,
    max_guests: 2,
  });

  // Invite Staff / Manager form
  const [newInvite, setNewInvite] = useState({
    staff_code: 'BLI-MGR-001',
    full_name: '',
    email: '',
    mobile: '',
    role: 'manager' as 'manager' | 'staff',
    branch_id: DEFAULT_BRANCH_IDS.dhankawadi as string,
  });

  // Expense form
  const today = new Date().toISOString().slice(0, 10);
  const [newExpense, setNewExpense] = useState({
    branch_id: DEFAULT_BRANCH_IDS.dhankawadi as string,
    category: 'Electricity' as ExpenseRecord['category'],
    description: '',
    amount: 0,
    expense_date: today,
    payment_method: 'upi' as PaymentMethod,
  });

  // Daily report generator state
  const [reportBranchId, setReportBranchId] = useState<string>(DEFAULT_BRANCH_IDS.dhankawadi);
  const [reportDate, setReportDate] = useState<string>(today);
  const [reportNotes, setReportNotes] = useState<string>('');

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (branchFilter !== 'all' && b.branch_id !== branchFilter) return false;
      if (dateFilter === 'today') return b.created_at.slice(0, 10) === today;
      if (dateFilter === 'yesterday') {
        const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        return b.created_at.slice(0, 10) === y;
      }
      return true;
    });
  }, [bookings, branchFilter, dateFilter, today]);

  const financial = useMemo(() => {
    const scopedBookings =
      branchFilter === 'all'
        ? bookings
        : bookings.filter((b) => b.branch_id === branchFilter);
    const scopedPayments =
      branchFilter === 'all'
        ? payments
        : payments.filter((p) => p.branch_id === branchFilter);
    const scopedExpenses =
      branchFilter === 'all'
        ? expenses
        : expenses.filter((e) => e.branch_id === branchFilter);

    return calculateFinancialSummary({
      bookings: scopedBookings,
      payments: scopedPayments,
      refunds: [],
      expenses: scopedExpenses,
    });
  }, [bookings, payments, expenses, branchFilter]);

  const branchChartData = useMemo(() => {
    return branches.map((b) => {
      const rev = payments
        .filter((p) => p.branch_id === b.id && (p.status === 'paid' || p.status === 'partially_paid'))
        .reduce((s, p) => s + p.amount, 0);
      const exp = expenses
        .filter((e) => e.branch_id === b.id)
        .reduce((s, e) => s + e.amount, 0);
      return {
        name: b.slug === 'nahre' ? 'Nahre' : 'Dhankawadi',
        Revenue: rev,
        Expenses: exp,
      };
    });
  }, [branches, payments, expenses]);

  const paymentDistData = useMemo(() => {
    return Object.entries(financial.paymentBreakdown)
      .filter(([, val]) => val > 0)
      .map(([method, val]) => ({ name: method.toUpperCase(), value: val }));
  }, [financial.paymentBreakdown]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Super Admin authentication required.
        </p>
        <button
          type="button"
          onClick={() => navigate('admin-login')}
          className="mt-4 rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
        >
          Go to Admin Login
        </button>
      </div>
    );
  }

  if (opsLoading && branches.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        <div className="h-64 animate-pulse rounded-2xl bg-stone-200 dark:bg-stone-800" />
      </div>
    );
  }

  const runAction = async (fn: () => Promise<void>, successMessage?: string) => {
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      await fn();
      if (successMessage) setNotice(successMessage);
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSavePrice = async (rule: PricingRule) => {
    const amt = Number(priceEdit[rule.id]);
    await runAction(
      () =>
        updatePricingInFirestore({
          rule,
          newAmount: amt,
          isEnabled: rule.is_enabled,
          reason: priceReason || 'Admin rate adjustment',
          actor: user,
        }),
      `Updated ${rule.label} to ${formatINR(amt)}. Future bookings use new rate.`
    );
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(async () => {
      await createRoomInFirestore({
        branchId: newRoom.branch_id,
        roomNumber: newRoom.room_number,
        floor: newRoom.floor,
        roomType: newRoom.room_type,
        isAc: newRoom.is_ac,
        maxGuests: newRoom.max_guests,
      });
      setNewRoom({ ...newRoom, room_number: '' });
    }, 'Room added to Cloud Firestore.');
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(async () => {
      await createStaffOrManagerInvite({
        email: newInvite.email,
        fullName: newInvite.full_name,
        staffCode: newInvite.staff_code,
        role: newInvite.role,
        branchId: newInvite.branch_id,
        mobile: newInvite.mobile,
        actor: user,
      });
      setNewInvite({
        ...newInvite,
        full_name: '',
        email: '',
        mobile: '',
        staff_code: `BLI-STF-00${staffInvites.length + 2}`,
      });
    }, 'Team invite saved. They can now sign in with Google via Manager / Staff Sign In.');
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(async () => {
      await createExpenseRecord({
        branchId: newExpense.branch_id,
        category: newExpense.category,
        description: newExpense.description,
        amount: newExpense.amount,
        expenseDate: newExpense.expense_date,
        paymentMethod: newExpense.payment_method,
        actor: user,
      });
      setNewExpense({ ...newExpense, description: '', amount: 0 });
    }, 'Operating expense recorded in Firestore Financial Ledger.');
  };

  const exportCsvFinancials = () => {
    const rows = [
      ['Type', 'Branch', 'Date', 'Category / Code', 'Amount (INR)', 'Method'],
      ...payments.map((p) => [
        'Income',
        p.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'Nahre' : 'Dhankawadi',
        p.paid_at.slice(0, 10),
        p.booking_code || p.id,
        String(p.amount),
        p.method,
      ]),
      ...expenses.map((e) => [
        'Expense',
        e.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'Nahre' : 'Dhankawadi',
        e.expense_date,
        `${e.category}: ${e.description}`,
        String(-e.amount),
        e.payment_method,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blossom-inn-financials-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      firebaseProjectId: system.firebaseProjectId,
      branches,
      rooms,
      pgRooms,
      pricing,
      bookings,
      customers,
      checkins,
      checkouts,
      payments,
      expenses,
      dailyReports,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blossom-inn-firestore-backup-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navButtons: Array<{ id: AdminSection; label: string; icon: React.ElementType }> = [
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'bookings', label: 'Bookings', icon: UserCheck },
    { id: 'rooms', label: 'Rooms & PG', icon: BedDouble },
    { id: 'pricing', label: 'Pricing', icon: IndianRupee },
    { id: 'staff', label: 'Staff & Managers', icon: Users },
    { id: 'financials', label: 'Financials', icon: TrendingUp },
    { id: 'reports', label: 'Daily Reports', icon: FileBarChart2 },
    { id: 'website', label: 'Branches & Site', icon: Settings },
    { id: 'logs', label: 'Firebase & Logs', icon: Database },
  ];

  const PIE_COLORS = ['#C59B43', '#171412', '#15803D', '#78716C', '#A16207'];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Firebase Connection Status */}
      {!system.seedInitialized && (
        <div className="no-print flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <div>
            <strong>Cloud Firestore Initial Setup:</strong> Click to safely verify and seed any
            missing Dhankawadi (16 rooms) and Nahre (18 rooms + 5 PG) records without overwriting
            existing documents.
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction(async () => {
                await ensureInitialFirestoreSeed(user.id);
              }, 'Branch and room defaults verified in Cloud Firestore.')
            }
            className="shrink-0 rounded-lg bg-amber-900 px-3.5 py-2 font-semibold text-white hover:bg-amber-800"
          >
            Initialize Missing Defaults
          </button>
        </div>
      )}

      {/* Header + Filters */}
      <div className="no-print flex flex-col justify-between gap-4 border-b border-stone-200 pb-5 lg:flex-row lg:items-center dark:border-stone-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7426] dark:text-[#C59B43]">
            Super Admin Command Center
          </p>
          <h1 className="font-display text-3xl font-semibold">
            Blossom Inn Operations &amp; Revenue
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            aria-label="Filter by branch"
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium dark:border-stone-700 dark:bg-stone-900"
          >
            <option value="all">All Branches (Combined)</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.slug === 'nahre' ? 'Nahre (Nare) Branch' : 'Dhankawadi Branch'}
              </option>
            ))}
          </select>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium dark:border-stone-700 dark:bg-stone-900"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
          </select>
        </div>
      </div>

      {/* Responsive Navigation Tabs */}
      <div className="no-print flex flex-wrap gap-1.5 rounded-xl bg-stone-200/70 p-1.5 dark:bg-stone-800">
        {navButtons.map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => setSection(btn.id)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              section === btn.id
                ? 'bg-white text-stone-950 shadow-sm dark:bg-stone-900 dark:text-stone-50'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-400'
            }`}
          >
            <btn.icon className="h-3.5 w-3.5" />
            <span>{btn.label}</span>
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="no-print rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}
      {notice && (
        <div className="no-print flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* SECTION 1: ANALYTICS */}
      {section === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Standard Rooms', val: rooms.length },
              { label: 'PG Rooms / Beds', val: `${pgRooms.length} / 25` },
              { label: 'Total Bookings', val: filteredBookings.length },
              {
                label: 'Available Rooms',
                val: rooms.filter((r) => r.status === 'available').length,
              },
              {
                label: 'Recognized Revenue',
                val: formatINR(financial.netCollectedRevenue),
              },
              {
                label: 'Net Profit',
                val: formatINR(financial.netOperatingProfit),
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
              >
                <p className="text-xs text-stone-500">{kpi.label}</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold">{kpi.val}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 lg:col-span-7 dark:border-stone-800 dark:bg-stone-900">
              <h2 className="font-display text-2xl font-semibold">
                Branch-Wise Revenue vs. Expenses
              </h2>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={branchChartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="name" />
                    <YAxis width={68} tickFormatter={(v) => `₹${v}`} />
                    <Tooltip formatter={(val) => formatINR(Number(val || 0))} />
                    <Bar
                      dataKey="Revenue"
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
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 lg:col-span-5 dark:border-stone-800 dark:bg-stone-900">
              <h2 className="font-display text-2xl font-semibold">
                Payment Mode Distribution
              </h2>
              <div className="mt-4 h-72 w-full">
                {paymentDistData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-stone-500">
                    No recorded payments yet for this selection.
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
        </div>
      )}

      {/* SECTION 2: BOOKINGS MANAGEMENT */}
      {section === 'bookings' && (
        <div className="space-y-4">
          {/* Mobile Cards */}
          <div className="space-y-3 sm:hidden">
            {filteredBookings.map((b) => (
              <div
                key={b.id}
                className="rounded-xl border border-stone-200 bg-white p-4 space-y-2 dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-sm font-bold">{b.booking_code}</span>
                  <span className="text-xs capitalize text-[#9A7426]">
                    {b.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-sm font-medium">
                  {b.customer_name} ({b.customer_mobile})
                </p>
                <p className="font-mono-tabular text-xs text-stone-500">
                  {b.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'Nahre' : 'Dhankawadi'} ·{' '}
                  {b.room_number ? `Room ${b.room_number}` : b.pg_room_number} · Paid{' '}
                  {formatINR(b.paid_amount)} / {formatINR(b.total_amount)}
                </p>
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  {b.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () => performCheckInAtomic({ booking: b, idVerified: true, actor: user }),
                          `Checked in ${b.booking_code}`
                        )
                      }
                      className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white"
                    >
                      Check In
                    </button>
                  )}
                  {b.status === 'checked_in' && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () =>
                            performCheckOutAtomic({
                              booking: b,
                              roomCondition: 'needs_cleaning',
                              actor: user,
                            }),
                          `Checked out ${b.booking_code}`
                        )
                      }
                      className="rounded bg-[#9A7426] px-2.5 py-1 font-semibold text-white"
                    >
                      Check Out
                    </button>
                  )}
                  {b.remaining_amount > 0 && b.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayTarget(b);
                        setPayAmount(b.remaining_amount);
                        setPayMethod('cash');
                      }}
                      className="rounded border border-stone-300 px-2.5 py-1 font-semibold dark:border-stone-700"
                    >
                      Record Payment
                    </button>
                  )}
                  {b.status !== 'cancelled' && b.status !== 'checked_out' && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () => cancelBookingAtomic(b),
                          `Cancelled ${b.booking_code}`
                        )
                      }
                      className="text-red-600 underline"
                    >
                      Cancel
                    </button>
                  )}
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
                  <th className="px-4 py-3">Branch / Room</th>
                  <th className="px-4 py-3">Total / Paid</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {filteredBookings.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono-tabular font-semibold">
                      {b.booking_code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{b.customer_name}</p>
                      <p className="font-mono-tabular text-xs text-stone-500">
                        {b.customer_mobile}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-xs">
                      {b.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'Nahre' : 'Dhankawadi'} ·{' '}
                      {b.room_number ? `Room ${b.room_number}` : b.pg_room_number}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-xs">
                      {formatINR(b.total_amount)} / {formatINR(b.paid_amount)}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize">
                      {b.status.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {b.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () =>
                                performCheckInAtomic({
                                  booking: b,
                                  idVerified: true,
                                  actor: user,
                                }),
                              `Checked in ${b.booking_code}`
                            )
                          }
                          className="text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          Check In
                        </button>
                      )}
                      {b.status === 'checked_in' && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () =>
                                performCheckOutAtomic({
                                  booking: b,
                                  roomCondition: 'needs_cleaning',
                                  actor: user,
                                }),
                              `Checked out ${b.booking_code}`
                            )
                          }
                          className="text-xs font-semibold text-[#9A7426] hover:underline"
                        >
                          Check Out
                        </button>
                      )}
                      {b.remaining_amount > 0 && b.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(b);
                            setPayAmount(b.remaining_amount);
                            setPayMethod('cash');
                          }}
                          className="text-xs font-semibold text-stone-700 hover:underline dark:text-stone-200"
                        >
                          Collect ₹
                        </button>
                      )}
                      {b.status !== 'cancelled' && b.status !== 'checked_out' && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => cancelBookingAtomic(b),
                              `Cancelled ${b.booking_code}`
                            )
                          }
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 3: ROOMS & PG MANAGEMENT */}
      {section === 'rooms' && (
        <div className="space-y-8">
          <form
            onSubmit={handleCreateRoom}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-white p-5 sm:grid-cols-5 dark:border-stone-800 dark:bg-stone-900"
          >
            <select
              value={newRoom.branch_id}
              onChange={(e) => setNewRoom({ ...newRoom, branch_id: e.target.value })}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.slug}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Room # (e.g. 117)"
              value={newRoom.room_number}
              onChange={(e) => setNewRoom({ ...newRoom, room_number: e.target.value })}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
            <input
              required
              placeholder="Room Type"
              value={newRoom.room_type}
              onChange={(e) => setNewRoom({ ...newRoom, room_type: e.target.value })}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
            <select
              value={newRoom.is_ac ? 'ac' : 'nonac'}
              onChange={(e) => setNewRoom({ ...newRoom, is_ac: e.target.value === 'ac' })}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ac">AC</option>
              <option value="nonac">Non-AC</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Add Standard Room
            </button>
          </form>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {rooms
              .filter((r) => branchFilter === 'all' || r.branch_id === branchFilter)
              .map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-stone-200 bg-white p-3 space-y-2 dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-sm font-bold">
                      {r.room_number}
                    </span>
                    <span className="text-[10px] text-stone-500">
                      {r.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'NAH' : 'DKW'}
                    </span>
                  </div>
                  <select
                    value={r.status}
                    onChange={(e) =>
                      runAction(() =>
                        updateRoomStatusInFirestore(r.id, e.target.value as RoomStatus)
                      )
                    }
                    className="w-full rounded border border-stone-200 bg-stone-50 px-2 py-1 text-xs capitalize dark:border-stone-700 dark:bg-stone-950"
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

          <div>
            <h3 className="font-display text-2xl font-semibold">Nahre PG Rooms &amp; Extra Beds</h3>
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
              {pgRooms.map((pg) => (
                <div
                  key={pg.id}
                  className="rounded-xl border border-stone-200 bg-white p-4 space-y-3 dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular font-bold">{pg.room_number}</span>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () => togglePgExtraBedsInFirestore(pg),
                          `Updated extra bed setting for ${pg.room_number}`
                        )
                      }
                      className="text-xs font-semibold text-[#9A7426] hover:underline"
                    >
                      {pg.extra_beds_enabled ? 'Disable Extra Beds' : 'Enable Extra Beds'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                    {(pg.beds || []).map((bed) => (
                      <div
                        key={bed.id}
                        className="rounded border border-stone-200 p-1.5 dark:border-stone-700"
                      >
                        <p className="font-semibold">{bed.bed_code}</p>
                        <p className="capitalize text-stone-500">{bed.status}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: PRICE MANAGEMENT & AUDIT HISTORY */}
      {section === 'pricing' && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-2xl font-semibold">
                  Branch &amp; PG Price Management
                </h2>
                <p className="text-xs text-stone-500">
                  Updates apply immediately across Firestore real-time listeners while preserving
                  confirmed booking amounts.
                </p>
              </div>
              <input
                type="text"
                value={priceReason}
                onChange={(e) => setPriceReason(e.target.value)}
                placeholder="Reason for price change..."
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {pricing.map((rule) => {
                const branchLabel =
                  rule.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'Nahre' : 'Dhankawadi';
                return (
                  <div
                    key={rule.id}
                    className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-semibold">
                        {branchLabel} — {rule.label}
                      </p>
                      <p className="text-xs text-stone-500">{rule.category}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={priceEdit[rule.id] ?? rule.amount}
                        onChange={(e) =>
                          setPriceEdit({ ...priceEdit, [rule.id]: e.target.value })
                        }
                        className="w-28 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSavePrice(rule)}
                        className="rounded-lg bg-[#171412] px-4 py-1.5 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
                      >
                        Update Rate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-2xl font-semibold">Price Change History</h3>
            {priceHistory.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">No rate changes logged yet.</p>
            ) : (
              <div className="mt-4 divide-y divide-stone-100 text-xs dark:divide-stone-800">
                {priceHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center"
                  >
                    <span>
                      {h.category} · {formatINR(h.old_price)} →{' '}
                      <strong>{formatINR(h.new_price)}</strong> ({h.reason})
                    </span>
                    <span className="font-mono-tabular text-stone-500">
                      {h.updated_by_name} · {new Date(h.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: STAFF & MANAGER PROVISIONING (GOOGLE AUTH INVITES + USERS) */}
      {section === 'staff' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateInvite}
            className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Authorize Manager or Staff Google Account
              </h2>
              <p className="text-xs text-stone-500">
                Add a team member&apos;s Google email. When they sign in via Manager / Staff Sign
                In, Firestore automatically assigns their role &amp; branch permissions.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                placeholder="Staff / Manager ID (e.g. BLI-MGR-001)"
                value={newInvite.staff_code}
                onChange={(e) => setNewInvite({ ...newInvite, staff_code: e.target.value })}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                required
                placeholder="Full Name"
                value={newInvite.full_name}
                onChange={(e) => setNewInvite({ ...newInvite, full_name: e.target.value })}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                required
                type="email"
                placeholder="Google Email Address"
                value={newInvite.email}
                onChange={(e) => setNewInvite({ ...newInvite, email: e.target.value })}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              />
              <select
                value={newInvite.role}
                onChange={(e) => {
                  const nextRole = e.target.value as 'manager' | 'staff';
                  setNewInvite({
                    ...newInvite,
                    role: nextRole,
                    branch_id:
                      nextRole === 'staff' && newInvite.branch_id === 'all'
                        ? DEFAULT_BRANCH_IDS.dhankawadi
                        : newInvite.branch_id,
                  });
                }}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="manager">Manager</option>
                <option value="staff">Staff</option>
              </select>
              <select
                value={newInvite.branch_id}
                onChange={(e) => setNewInvite({ ...newInvite, branch_id: e.target.value })}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                {newInvite.role === 'manager' && <option value="all">All Branches (Manager)</option>}
              </select>
              <input
                type="tel"
                placeholder="Mobile (Optional)"
                value={newInvite.mobile}
                onChange={(e) => setNewInvite({ ...newInvite, mobile: e.target.value })}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Authorize Team Email
            </button>
          </form>

          {/* Authorized Invites Table */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-xl font-semibold">Authorized Team Invites</h3>
            {staffInvites.length === 0 ? (
              <p className="text-xs text-stone-500">No manager or staff emails invited yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 text-xs text-stone-500 dark:border-stone-800">
                    <tr>
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 pr-3">Name / Email</th>
                      <th className="py-2 pr-3">Role / Branch</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {staffInvites.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 pr-3 font-mono-tabular text-xs font-semibold">
                          {inv.staff_code}
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium">{inv.full_name}</p>
                          <p className="text-xs text-stone-500">{inv.email}</p>
                        </td>
                        <td className="py-2.5 pr-3 text-xs capitalize">
                          {inv.role} ·{' '}
                          {inv.branch_id === 'all'
                            ? 'All'
                            : inv.branch_id === DEFAULT_BRANCH_IDS.nahre
                            ? 'Nahre'
                            : 'Dhankawadi'}
                        </td>
                        <td className="py-2.5 pr-3 text-xs">
                          {inv.is_active ? 'Active' : 'Disabled'}
                        </td>
                        <td className="py-2.5 text-right space-x-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => runAction(() => toggleStaffInviteActive(inv))}
                            className="text-xs font-semibold text-[#9A7426] hover:underline"
                          >
                            {inv.is_active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => runAction(() => deleteStaffInvite(inv.id))}
                            className="text-xs font-semibold text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Active Registered Users Role Controls */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 dark:border-stone-800 dark:bg-stone-900">
            <h3 className="font-display text-xl font-semibold">Registered User Accounts</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-200 text-xs text-stone-500 dark:border-stone-800">
                  <tr>
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Branch</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium">{u.full_name}</p>
                        <p className="text-xs text-stone-500">{u.email}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          disabled={u.uid === user.id}
                          value={u.role}
                          onChange={(e) =>
                            runAction(() =>
                              updateUserRoleOrActive({
                                user: u,
                                role: e.target.value as UserRole,
                              })
                            )
                          }
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-xs capitalize dark:border-stone-700 dark:bg-stone-950"
                        >
                          <option value="customer">Customer</option>
                          <option value="staff">Staff</option>
                          <option value="manager">Manager</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          disabled={u.uid === user.id}
                          value={u.branch_id}
                          onChange={(e) =>
                            runAction(() =>
                              updateUserRoleOrActive({ user: u, branchId: e.target.value })
                            )
                          }
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-xs dark:border-stone-700 dark:bg-stone-950"
                        >
                          <option value="public">Public</option>
                          <option value={DEFAULT_BRANCH_IDS.dhankawadi}>Dhankawadi</option>
                          <option value={DEFAULT_BRANCH_IDS.nahre}>Nahre</option>
                          <option value="all">All</option>
                        </select>
                      </td>
                      <td className="py-2.5 text-right">
                        {u.uid !== user.id && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(() =>
                                updateUserRoleOrActive({ user: u, isActive: !u.is_active })
                              )
                            }
                            className="text-xs font-semibold text-[#9A7426] hover:underline"
                          >
                            {u.is_active ? 'Active (Deactivate)' : 'Inactive (Activate)'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: FINANCIAL MANAGEMENT & P&L */}
      {section === 'financials' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <p className="text-xs text-stone-500">Collected Revenue</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {formatINR(financial.netCollectedRevenue)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <p className="text-xs text-stone-500">Outstanding Receivables</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-amber-700 dark:text-amber-400">
                {formatINR(financial.outstandingAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <p className="text-xs text-stone-500">Operating Expenses</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold">
                {formatINR(financial.totalExpenses)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <p className="text-xs text-stone-500">Net Operating Profit</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#9A7426] dark:text-[#C59B43]">
                {formatINR(financial.netOperatingProfit)}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap gap-3">
            <button
              type="button"
              onClick={exportCsvFinancials}
              className="inline-flex items-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              <Download className="h-4 w-4" />
              <span>Export Excel / CSV Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-200"
            >
              <Printer className="h-4 w-4" />
              <span>Print PDF P&amp;L Report</span>
            </button>
          </div>

          <form
            onSubmit={handleCreateExpense}
            className="no-print rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <h2 className="font-display text-2xl font-semibold">Record Operating Expense</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              <select
                value={newExpense.branch_id}
                onChange={(e) =>
                  setNewExpense({ ...newExpense, branch_id: e.target.value })
                }
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.slug}
                  </option>
                ))}
              </select>
              <select
                value={newExpense.category}
                onChange={(e) =>
                  setNewExpense({
                    ...newExpense,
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
              <input
                required
                placeholder="Description"
                value={newExpense.description}
                onChange={(e) =>
                  setNewExpense({ ...newExpense, description: e.target.value })
                }
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                required
                type="number"
                min={1}
                placeholder="Amount (₹)"
                value={newExpense.amount || ''}
                onChange={(e) =>
                  setNewExpense({ ...newExpense, amount: Number(e.target.value) })
                }
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                Add Expense
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-950">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-mono-tabular text-xs">{e.expense_date}</td>
                    <td className="px-4 py-3 text-xs">
                      {e.branch_id === DEFAULT_BRANCH_IDS.nahre ? 'Nahre' : 'Dhankawadi'}
                    </td>
                    <td className="px-4 py-3 font-medium">{e.category}</td>
                    <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-400">
                      {e.description}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                      {formatINR(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 7: DAILY REPORTS */}
      {section === 'reports' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900">
            <h2 className="font-display text-2xl font-semibold">
              Daily Branch Closeout Reports
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                value={reportBranchId}
                onChange={(e) => setReportBranchId(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                type="text"
                placeholder="Report notes (optional)"
                value={reportNotes}
                onChange={(e) => setReportNotes(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const targetBranch = branches.find((b) => b.id === reportBranchId);
                  if (!targetBranch) return;
                  runAction(async () => {
                    await generateAndSaveDailyReport({
                      branch: targetBranch,
                      reportDate,
                      bookings,
                      checkins,
                      checkouts,
                      payments,
                      expenses,
                      notes: reportNotes,
                      actor: user,
                    });
                    setReportNotes('');
                  }, `Daily report generated for ${targetBranch.slug} on ${reportDate}.`);
                }}
                className="rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                Generate &amp; Save Report
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <div className="divide-y divide-stone-100 text-xs dark:divide-stone-800">
              {dailyReports.length === 0 ? (
                <p className="text-stone-500">No daily reports generated yet.</p>
              ) : (
                dailyReports.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-sm">
                        {r.branch_name} — <span className="font-mono-tabular">{r.report_date}</span>
                      </p>
                      <p className="text-stone-500">
                        Bookings: {r.total_bookings} · Check-Ins: {r.total_checkins} · Check-Outs:{' '}
                        {r.total_checkouts}
                      </p>
                      <p className="font-mono-tabular text-stone-600 dark:text-stone-400">
                        Cash: {formatINR(r.cash_total)} · UPI: {formatINR(r.upi_total)} · OYO Pay:{' '}
                        {formatINR(r.oyo_total)} · Other: {formatINR(r.other_total)}
                      </p>
                    </div>
                    <div className="font-mono-tabular sm:text-right">
                      <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        Collected: {formatINR(r.total_collected)}
                      </p>
                      <p className="text-stone-500">
                        Expenses: {formatINR(r.total_expenses)} · Net: {formatINR(r.net_profit)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 8: WEBSITE & BRANCH SETTINGS */}
      {section === 'website' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              await runAction(
                () =>
                  updateSiteSettingsInFirestore({
                    ...settings,
                    brandName: String(fd.get('brandName') || settings.brandName),
                    tagline: String(fd.get('tagline') || settings.tagline),
                    subtext: String(fd.get('subtext') || settings.subtext),
                    supportEmail: String(fd.get('supportEmail') || settings.supportEmail),
                  }),
                'Website settings updated across public pages.'
              );
            }}
            className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <h2 className="font-display text-2xl font-semibold">Public Website Information</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Brand Name</label>
                <input
                  name="brandName"
                  defaultValue={settings.brandName}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Support Email</label>
                <input
                  name="supportEmail"
                  defaultValue={settings.supportEmail}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Hero Tagline</label>
                <input
                  name="tagline"
                  defaultValue={settings.tagline}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Hero Subtext</label>
                <input
                  name="subtext"
                  defaultValue={settings.subtext}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#171412] px-5 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              Save Website Settings
            </button>
          </form>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {branches.map((branch) => (
              <form
                key={branch.id}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  await runAction(
                    () =>
                      updateBranchInFirestore({
                        branchId: branch.id,
                        name: String(fd.get('name') || branch.name),
                        phone: String(fd.get('phone') || branch.phone),
                        address: String(fd.get('address') || branch.address),
                        mapsUrl: String(fd.get('maps_url') || branch.maps_url),
                      }),
                    `Updated ${branch.slug} branch details.`
                  );
                }}
                className="rounded-2xl border border-stone-200 bg-white p-6 space-y-3 dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl font-semibold">{branch.name}</h2>
                  <Building2 className="h-4 w-4 text-[#C59B43]" />
                </div>
                <div>
                  <label className="block text-xs font-medium">Branch Display Name</label>
                  <input
                    name="name"
                    defaultValue={branch.name}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Address</label>
                  <input
                    name="address"
                    defaultValue={branch.address}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium">Reception Phone</label>
                    <input
                      name="phone"
                      defaultValue={branch.phone}
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-mono-tabular dark:border-stone-700 dark:bg-stone-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium">Google Maps URL</label>
                    <input
                      name="maps_url"
                      defaultValue={branch.maps_url}
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <a
                    href={branch.maps_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[#9A7426] hover:underline"
                  >
                    Test Google Maps Link
                  </a>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-[#171412] px-4 py-1.5 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
                  >
                    Update Branch
                  </button>
                </div>
              </form>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 9: FIREBASE & OPERATIONAL LOGS */}
      {section === 'logs' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Cloud Firestore &amp; Operational Backup
              </h2>
              <p className="text-xs text-stone-500">
                Project: <span className="font-mono-tabular">{system.firebaseProjectId}</span> ·
                Database: <span className="font-mono-tabular">{system.firestoreDatabaseId}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={exportJsonBackup}
              className="inline-flex items-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
            >
              <Download className="h-4 w-4" />
              <span>Export JSON Backup</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-display text-xl font-semibold">Recent Check-Ins</h3>
              <div className="mt-3 divide-y divide-stone-100 text-xs dark:divide-stone-800">
                {checkins.slice(0, 15).map((ci) => (
                  <div key={ci.id} className="flex items-center justify-between py-2">
                    <span>
                      <strong className="font-mono-tabular">{ci.booking_code}</strong> ·{' '}
                      {ci.customer_name} (Room {ci.room_number || 'PG'})
                    </span>
                    <span className="font-mono-tabular text-stone-500">
                      {new Date(ci.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
                {checkins.length === 0 && (
                  <p className="py-2 text-stone-500">No check-ins recorded yet.</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-display text-xl font-semibold">Recent Check-Outs</h3>
              <div className="mt-3 divide-y divide-stone-100 text-xs dark:divide-stone-800">
                {checkouts.slice(0, 15).map((co) => (
                  <div key={co.id} className="flex items-center justify-between py-2">
                    <span>
                      <strong className="font-mono-tabular">{co.booking_code}</strong> ·{' '}
                      {co.customer_name} ({co.room_condition.replace('_', ' ')})
                    </span>
                    <span className="font-mono-tabular text-stone-500">
                      {formatINR(co.final_settled_amount)}
                    </span>
                  </div>
                ))}
                {checkouts.length === 0 && (
                  <p className="py-2 text-stone-500">No check-outs recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await runAction(async () => {
                await recordPaymentAtomic({
                  booking: payTarget,
                  amount: payAmount,
                  method: payMethod,
                  referenceNo: payRef,
                  actor: user,
                  submissionSalt: `${payTarget.id}_${Date.now()}`,
                });
                setPayTarget(null);
                setPayRef('');
              }, `Payment recorded for ${payTarget.booking_code}.`);
            }}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <h3 className="font-display text-2xl font-semibold">
              Record Payment · {payTarget.booking_code}
            </h3>
            <p className="text-xs text-stone-500">
              Remaining Balance: {formatINR(payTarget.remaining_amount)}
            </p>
            <div>
              <label className="block text-xs font-medium">Payment Mode</label>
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
                max={payTarget.remaining_amount}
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
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-[#171412] py-2.5 text-sm font-semibold text-white dark:bg-[#C59B43] dark:text-stone-950"
              >
                {busy ? 'Saving...' : 'Confirm Payment'}
              </button>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm dark:border-stone-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
