import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, FIREBASE_META, testConnection } from '../firebase';
import { BLOSSOM_GALLERY_ASSETS } from '../data/blossomAssets';
import {
  buildDefaultBranches,
  buildDefaultPgRooms,
  buildDefaultPricing,
  buildDefaultRooms,
  DEFAULT_SITE_SETTINGS,
  ensureInitialFirestoreSeed,
  resolveOrProvisionUserProfile,
  signInWithGooglePopup,
  signOutFirebase,
  subscribePublicCatalog,
  subscribeRoleOperations,
  type OperationsRealtimeState,
} from '../services/firestoreLodge';
import { DEFAULT_BRANCH_IDS } from '../utils/bookingRules';
import type {
  AuthSessionUser,
  Booking,
  Branch,
  CheckinRecord,
  CheckoutRecord,
  CustomerRecord,
  DailyReport,
  ExpenseRecord,
  GuestReview,
  PaymentRecord,
  PgRoom,
  PriceHistoryEntry,
  PricingRule,
  Room,
  RoomLock,
  SiteSettings,
  StaffInviteRecord,
  SystemStatus,
  UserProfileRecord,
  WebsiteImage,
} from '../types/lodge';

export type AppRoute =
  | 'home'
  | 'about'
  | 'dhankawadi'
  | 'nahre'
  | 'room-details'
  | 'gallery'
  | 'booking'
  | 'contact'
  | 'register'
  | 'login'
  | 'profile'
  | 'my-bookings'
  | 'payment'
  | 'confirmation'
  | 'staff-login'
  | 'staff-dashboard'
  | 'admin-login'
  | 'admin-dashboard';

interface AppContextValue {
  route: AppRoute;
  navigate: (next: AppRoute, options?: { branchId?: string; room?: Room; booking?: Booking }) => void;
  selectedBranchId: string;
  setSelectedBranchId: (id: string) => void;
  selectedRoom: Room | null;
  activeBooking: Booking | null;
  setActiveBooking: (b: Booking | null) => void;
  system: SystemStatus;
  branches: Branch[];
  rooms: Room[];
  pgRooms: PgRoom[];
  pricing: PricingRule[];
  images: WebsiteImage[];
  reviews: GuestReview[];
  settings: SiteSettings;
  roomLocks: RoomLock[];
  bookings: Booking[];
  customers: CustomerRecord[];
  checkins: CheckinRecord[];
  checkouts: CheckoutRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  dailyReports: DailyReport[];
  users: UserProfileRecord[];
  staffInvites: StaffInviteRecord[];
  priceHistory: PriceHistoryEntry[];
  loading: boolean;
  authLoading: boolean;
  opsLoading: boolean;
  refreshBootstrap: () => Promise<void>;
  user: AuthSessionUser | null;
  signInWithGoogle: () => Promise<AuthSessionUser>;
  logout: () => Promise<void>;
  darkMode: boolean;
  toggleDarkMode: () => void;
}

const EMPTY_OPS: OperationsRealtimeState = {
  customers: [],
  bookings: [],
  checkins: [],
  checkouts: [],
  payments: [],
  expenses: [],
  dailyReports: [],
  users: [],
  staffInvites: [],
  priceHistory: [],
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>('home');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(DEFAULT_BRANCH_IDS.dhankawadi);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);

  const [firestoreConnected, setFirestoreConnected] = useState<boolean>(true);
  const [seedInitialized, setSeedInitialized] = useState<boolean>(false);

  const [branches, setBranches] = useState<Branch[]>(() => buildDefaultBranches());
  const [rooms, setRooms] = useState<Room[]>(() => buildDefaultRooms());
  const [pgRooms, setPgRooms] = useState<PgRoom[]>(() => buildDefaultPgRooms());
  const [pricing, setPricing] = useState<PricingRule[]>(() => buildDefaultPricing());
  const [images] = useState<WebsiteImage[]>(() => BLOSSOM_GALLERY_ASSETS);
  const [reviews, setReviews] = useState<GuestReview[]>([]);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [roomLocks, setRoomLocks] = useState<RoomLock[]>([]);

  const [ops, setOps] = useState<OperationsRealtimeState>(EMPTY_OPS);
  const [loading, setLoading] = useState<boolean>(true);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [opsLoading, setOpsLoading] = useState<boolean>(false);
  const [user, setUser] = useState<AuthSessionUser | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('blossom_theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('blossom_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('blossom_theme', 'light');
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Real-time public Firestore subscriptions (branches, rooms, pg_rooms, pricing, reviews, settings, room_locks)
  useEffect(() => {
    testConnection().then(setFirestoreConnected);
    const unsubscribe = subscribePublicCatalog({
      onBranches: setBranches,
      onRooms: setRooms,
      onPgRooms: setPgRooms,
      onPricing: setPricing,
      onReviews: setReviews,
      onSettings: setSettings,
      onRoomLocks: setRoomLocks,
      onSeedStatus: setSeedInitialized,
      onReady: () => setLoading(false),
    });
    return () => unsubscribe();
  }, []);

  // Firebase Auth listener + User role resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setOps(EMPTY_OPS);
        setAuthLoading(false);
        return;
      }
      setAuthLoading(true);
      try {
        const profile = await resolveOrProvisionUserProfile(fbUser);
        setUser(profile);
      } catch (err) {
        console.error('Auth profile resolution error:', err);
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Role-scoped real-time operational Firestore listeners
  useEffect(() => {
    if (!user) {
      setOps(EMPTY_OPS);
      setOpsLoading(false);
      return;
    }
    setOpsLoading(true);
    const unsub = subscribeRoleOperations(user, (partial) => {
      setOps((prev) => ({ ...prev, ...partial }));
      setOpsLoading(false);
    });
    const timer = window.setTimeout(() => setOpsLoading(false), 1200);
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [user]);

  const refreshBootstrap = useCallback(async () => {
    const ok = await testConnection();
    setFirestoreConnected(ok);
    if (user?.role === 'admin') {
      await ensureInitialFirestoreSeed(user.id);
    }
  }, [user]);

  const signInWithGoogle = useCallback(async (): Promise<AuthSessionUser> => {
    const profile = await signInWithGooglePopup();
    setUser(profile);
    return profile;
  }, []);

  const logout = useCallback(async () => {
    await signOutFirebase();
    setUser(null);
    setOps(EMPTY_OPS);
    setRoute('home');
  }, []);

  const navigate = useCallback(
    (
      next: AppRoute,
      options?: { branchId?: string; room?: Room; booking?: Booking }
    ) => {
      if (options?.branchId) setSelectedBranchId(options.branchId);
      if (options?.room) setSelectedRoom(options.room);
      if (options?.booking) setActiveBooking(options.booking);
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const system: SystemStatus = {
    firebaseProjectId: FIREBASE_META.projectId,
    firestoreDatabaseId: FIREBASE_META.firestoreDatabaseId,
    firestoreConnected,
    seedInitialized,
    mode: 'firebase_live',
  };

  return (
    <AppContext.Provider
      value={{
        route,
        navigate,
        selectedBranchId,
        setSelectedBranchId,
        selectedRoom,
        activeBooking,
        setActiveBooking,
        system,
        branches,
        rooms,
        pgRooms,
        pricing,
        images,
        reviews,
        settings,
        roomLocks,
        bookings: ops.bookings,
        customers: ops.customers,
        checkins: ops.checkins,
        checkouts: ops.checkouts,
        payments: ops.payments,
        expenses: ops.expenses,
        dailyReports: ops.dailyReports,
        users: ops.users,
        staffInvites: ops.staffInvites,
        priceHistory: ops.priceHistory,
        loading,
        authLoading,
        opsLoading,
        refreshBootstrap,
        user,
        signInWithGoogle,
        logout,
        darkMode,
        toggleDarkMode,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
