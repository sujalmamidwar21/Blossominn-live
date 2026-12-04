import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, db, googleProvider } from '../firebase';
import { BLOSSOM_GALLERY_ASSETS } from '../data/blossomAssets';
import { OperationType, handleFirestoreError } from '../lib/firestoreErrors';
import type {
  AuthSessionUser,
  Booking,
  BookingStatus,
  BookingType,
  Branch,
  CheckinRecord,
  CheckoutRecord,
  CustomerRecord,
  DailyReport,
  ExpenseRecord,
  GuestReview,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PgBed,
  PgRoom,
  PriceHistoryEntry,
  PricingCategory,
  PricingRule,
  Room,
  RoomLock,
  RoomStatus,
  SiteSettings,
  StaffInviteRecord,
  UserProfileRecord,
  UserRole,
} from '../types/lodge';
import {
  BRANCH_ROOM_CAPACITIES,
  DEFAULT_BRANCH_IDS,
  aggregateDailyReport,
  buildPaymentIdempotencyKey,
  buildRoomLockId,
  calculateBookingQuote,
  clampString,
  computeStayWindow,
  hasRoomLockCollision,
  sanitizeAadhaar,
  sanitizeFirestoreId,
  toShortCustomerName,
} from '../utils/bookingRules';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'sujalmamidwar19@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'sujalmamidwar19@gmail.com',
  'mamidwarsir22@gmail.com',
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandName: 'Blossom Inn Lodge',
  tagline: 'Comfort, Privacy and Hospitality',
  subtext: 'AC & Non-AC Rooms · Family & Couple Friendly · Corporate & PG Stay',
  supportEmail: 'care@blossominnlodge.in',
  dhankawadiPhone: '+91 86699 48999',
  nahrePhone: '+91 86699 48994',
  checkInTime: '12:00 PM',
  checkOutTime: '11:00 AM',
};

export function tsToIso(val: unknown, fallback?: string): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) return val;
  return fallback || new Date().toISOString();
}

export async function emailToInviteId(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `inv_${hex.slice(0, 48)}`;
}

export function buildDefaultBranches(): Branch[] {
  return [
    {
      id: DEFAULT_BRANCH_IDS.dhankawadi,
      slug: 'dhankawadi',
      name: 'Blossom Inn Lodge — Dhankawadi',
      tagline: 'Executive Comfort & Private Stays near K.K Market Signal',
      address: 'Near Satayu Hospital, K.K Market Signal, Balaji Nagar, Dhankawadi, Pune - 411043',
      city: 'Pune',
      pincode: '411043',
      phone: '+91 86699 48999',
      whatsapp: '918669948999',
      email: 'dhankawadi@blossominnlodge.in',
      maps_url:
        'https://www.google.com/maps/search/?api=1&query=Blossom+Inn+Dhankawadi+Balaji+Nagar+Pune+411043',
      total_standard_rooms: BRANCH_ROOM_CAPACITIES.dhankawadi,
      has_pg: false,
      is_active: true,
    },
    {
      id: DEFAULT_BRANCH_IDS.nahre,
      slug: 'nahre',
      name: 'Blossom Inn Lodge & PG — Nahre (Nare)',
      tagline: 'Safe Lodging & Student / Corporate PG near Zeal College Chowk',
      address: 'Near Jogeshwari Misal, Zeal College Chowk, Narhe, Pune - 411041',
      city: 'Pune',
      pincode: '411041',
      phone: '+91 86699 48994',
      whatsapp: '918669948994',
      email: 'nahre@blossominnlodge.in',
      maps_url:
        'https://www.google.com/maps/search/?api=1&query=Blossom+Inn+Zeal+College+Chowk+Narhe+Pune+411041',
      total_standard_rooms: BRANCH_ROOM_CAPACITIES.nahre,
      has_pg: true,
      is_active: true,
    },
  ];
}

export function buildDefaultRooms(): Room[] {
  const list: Room[] = [];
  // 16 Dhankawadi rooms (101 - 116)
  for (let i = 1; i <= BRANCH_ROOM_CAPACITIES.dhankawadi; i++) {
    const roomNum = String(100 + i);
    const isExecutive = i % 4 === 0;
    list.push({
      id: `room-dkw-${roomNum}`,
      branch_id: DEFAULT_BRANCH_IDS.dhankawadi,
      room_number: roomNum,
      floor: i <= 8 ? 1 : 2,
      room_type: isExecutive ? 'Executive Suite AC' : 'Deluxe AC Room',
      is_ac: true,
      max_guests: isExecutive ? 3 : 2,
      status: 'available',
      amenities: ['Split AC', 'High-Speed Wi-Fi', 'Smart TV', 'Electric Kettle', 'Hot Water'],
      description:
        'Spacious private suite with crisp cotton bedding, air conditioning, smart TV, and hygienic attached bath.',
      image_url:
        BLOSSOM_GALLERY_ASSETS[(i % 6) + 1]?.public_url || BLOSSOM_GALLERY_ASSETS[1].public_url,
      is_active: true,
    });
  }

  // 18 Nahre / Nare rooms (201 - 218)
  for (let i = 1; i <= BRANCH_ROOM_CAPACITIES.nahre; i++) {
    const roomNum = String(200 + i);
    const isAc = i <= 12;
    list.push({
      id: `room-nah-${roomNum}`,
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      room_number: roomNum,
      floor: i <= 9 ? 1 : 2,
      room_type: isAc ? 'Comfort AC Room' : 'Standard Non-AC Room',
      is_ac: isAc,
      max_guests: 2,
      status: 'available',
      amenities: isAc
        ? ['AC', 'Wi-Fi', 'Smart TV', 'Hot Water', '24x7 Reception']
        : ['Ceiling Fan', 'Wi-Fi', 'TV', 'Hot Water', '24x7 Reception'],
      description:
        'Quiet, well-ventilated room near Zeal College Chowk ideal for solo travellers, couples, and visiting families.',
      image_url:
        BLOSSOM_GALLERY_ASSETS[(i % 5) + 2]?.public_url || BLOSSOM_GALLERY_ASSETS[2].public_url,
      is_active: true,
    });
  }
  return list;
}

export function buildDefaultPgRooms(): PgRoom[] {
  const result: PgRoom[] = [];
  const bedLabels: Array<{ code: string; isExtra: boolean }> = [
    { code: 'Bed A', isExtra: false },
    { code: 'Bed B', isExtra: false },
    { code: 'Bed C', isExtra: false },
    { code: 'Extra 1', isExtra: true },
    { code: 'Extra 2', isExtra: true },
  ];
  for (let i = 1; i <= 5; i++) {
    const pgId = `pg-room-${i}`;
    const beds: PgBed[] = bedLabels.map((b) => ({
      id: `${pgId}-${b.code.toLowerCase().replace(/\s+/g, '-')}`,
      pg_room_id: pgId,
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      bed_code: b.code,
      is_extra_bed: b.isExtra,
      is_permitted: true,
      status: 'available',
    }));
    result.push({
      id: pgId,
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      room_number: `PG-${i}`,
      floor: 3,
      standard_beds_count: 3,
      max_extra_beds: 2,
      extra_beds_enabled: true,
      status: 'available',
      amenities: ['Wi-Fi', 'Personal Wardrobe', 'Study Desk', 'RO Drinking Water', 'Housekeeping'],
      image_url: BLOSSOM_GALLERY_ASSETS[3].public_url,
      is_active: true,
      beds,
    });
  }
  return result;
}

export function buildDefaultPricing(): PricingRule[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'price-dkw-full',
      branch_id: DEFAULT_BRANCH_IDS.dhankawadi,
      category: 'standard_full_day',
      label: 'Full-Day Stay (12:00 PM - 11:00 AM)',
      amount: 1200,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-dkw-3h',
      branch_id: DEFAULT_BRANCH_IDS.dhankawadi,
      category: 'standard_three_hour',
      label: 'Three-Hour Short Stay',
      amount: 650,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-dkw-eb',
      branch_id: DEFAULT_BRANCH_IDS.dhankawadi,
      category: 'extra_bed',
      label: 'Additional Extra Bed',
      amount: 300,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-nah-full',
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      category: 'standard_full_day',
      label: 'Full-Day Stay (12:00 PM - 11:00 AM)',
      amount: 800,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-nah-3h',
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      category: 'standard_three_hour',
      label: 'Three-Hour Short Stay',
      amount: 500,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-nah-eb',
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      category: 'extra_bed',
      label: 'Additional Extra Bed',
      amount: 250,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-nah-pg-room',
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      category: 'pg_room',
      label: 'PG Full Room Package (Monthly)',
      amount: 13500,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-nah-pg-bed',
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      category: 'pg_bed',
      label: 'PG Individual Bed (Monthly)',
      amount: 4500,
      is_enabled: true,
      updated_at: nowIso,
    },
    {
      id: 'price-nah-pg-eb',
      branch_id: DEFAULT_BRANCH_IDS.nahre,
      category: 'pg_extra_bed',
      label: 'PG Extra Bed Allocation (Monthly)',
      amount: 3500,
      is_enabled: true,
      updated_at: nowIso,
    },
  ];
}

// ============================================================================
// IDEMPOTENT INITIAL SEEDING (NEVER OVERWRITES OR DELETES EXISTING DATA)
// ============================================================================

export async function ensureInitialFirestoreSeed(adminUid: string): Promise<boolean> {
  let seededAnything = false;

  // 1. Branches
  try {
    const branchSnap = await getDocs(collection(db, 'branches'));
    if (branchSnap.empty) {
      for (const b of buildDefaultBranches()) {
        await setDoc(doc(db, 'branches', b.id), {
          ...b,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      seededAnything = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'branches');
  }

  // 2. Standard Rooms (16 Dhankawadi + 18 Nahre/Nare)
  try {
    const roomSnap = await getDocs(collection(db, 'rooms'));
    if (roomSnap.empty) {
      for (const r of buildDefaultRooms()) {
        await setDoc(doc(db, 'rooms', r.id), {
          id: r.id,
          branch_id: r.branch_id,
          room_number: r.room_number,
          floor: r.floor,
          room_type: r.room_type,
          is_ac: r.is_ac,
          max_guests: r.max_guests,
          status: r.status,
          amenities: r.amenities,
          description: r.description,
          image_url: r.image_url || '',
          is_active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      seededAnything = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'rooms');
  }

  // 3. PG Rooms
  try {
    const pgSnap = await getDocs(collection(db, 'pg_rooms'));
    if (pgSnap.empty) {
      for (const pg of buildDefaultPgRooms()) {
        await setDoc(doc(db, 'pg_rooms', pg.id), {
          id: pg.id,
          branch_id: pg.branch_id,
          room_number: pg.room_number,
          floor: pg.floor,
          standard_beds_count: pg.standard_beds_count,
          max_extra_beds: pg.max_extra_beds,
          extra_beds_enabled: pg.extra_beds_enabled,
          status: pg.status,
          amenities: pg.amenities,
          beds: pg.beds || [],
          image_url: pg.image_url || '',
          is_active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      seededAnything = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'pg_rooms');
  }

  // 4. Pricing Rules
  try {
    const pricingSnap = await getDocs(collection(db, 'pricing'));
    if (pricingSnap.empty) {
      for (const p of buildDefaultPricing()) {
        await setDoc(doc(db, 'pricing', p.id), {
          ...p,
          updatedAt: serverTimestamp(),
        });
      }
      seededAnything = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'pricing');
  }

  // 5. Settings
  try {
    const settingsRef = doc(db, 'settings', 'site');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        ...DEFAULT_SITE_SETTINGS,
        updatedAt: serverTimestamp(),
      });
      seededAnything = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/site');
  }

  // 6. Approved Initial Reviews (only if collection empty)
  try {
    const revSnap = await getDocs(query(collection(db, 'reviews'), where('is_approved', '==', true)));
    if (revSnap.empty) {
      const seedReviews = [
        {
          id: 'rev-seed-1',
          branch_id: DEFAULT_BRANCH_IDS.dhankawadi,
          customer_name: 'Rohan Kulkarni',
          rating: 5,
          comment:
            'Spotless AC rooms right near KK Market Signal. Smooth check-in and attentive front desk.',
          stay_type: 'Full-Day Stay',
          is_approved: true,
          created_by: adminUid,
        },
        {
          id: 'rev-seed-2',
          branch_id: DEFAULT_BRANCH_IDS.nahre,
          customer_name: 'Aarav Patil',
          rating: 5,
          comment:
            'Best PG stay near Zeal College Chowk. Individual bed allocation, tidy rooms, and strong Wi-Fi.',
          stay_type: 'PG Stay',
          is_approved: true,
          created_by: adminUid,
        },
      ];
      for (const rv of seedReviews) {
        await setDoc(doc(db, 'reviews', rv.id), {
          ...rv,
          createdAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'reviews');
  }

  return seededAnything;
}

// ============================================================================
// FIREBASE AUTHENTICATION & USER PROFILE RESOLUTION
// ============================================================================

export async function signInWithGooglePopup(): Promise<AuthSessionUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return resolveOrProvisionUserProfile(result.user);
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

const inflightProfileResolutions = new Map<string, Promise<AuthSessionUser>>();

async function lookupActiveStaffInvite(fbUser: FirebaseUser, email: string): Promise<StaffInviteRecord | null> {
  if (!email || !fbUser.emailVerified) return null;
  const inviteId = await emailToInviteId(email);
  try {
    const directSnap = await getDoc(doc(db, 'staff_invites', inviteId));
    if (directSnap.exists()) {
      const d = directSnap.data();
      if (d.is_active === true && String(d.email || '').toLowerCase() === email) {
        return {
          id: directSnap.id,
          email: d.email,
          full_name: d.full_name,
          staff_code: d.staff_code,
          role: d.role,
          branch_id: d.branch_id,
          mobile: d.mobile || null,
          is_active: Boolean(d.is_active),
          created_by: d.created_by,
          created_at: tsToIso(d.createdAt),
        };
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `staff_invites/${inviteId}`);
  }

  // Fallback query for any legacy invite document IDs
  try {
    const inviteSnap = await getDocs(
      query(collection(db, 'staff_invites'), where('email', '==', email))
    );
    const firstDoc = inviteSnap.docs[0];
    if (firstDoc) {
      const d = firstDoc.data();
      if (d.is_active === true && String(d.email || '').toLowerCase() === email) {
        return {
          id: firstDoc.id,
          email: d.email,
          full_name: d.full_name,
          staff_code: d.staff_code,
          role: d.role,
          branch_id: d.branch_id,
          mobile: d.mobile || null,
          is_active: Boolean(d.is_active),
          created_by: d.created_by,
          created_at: tsToIso(d.createdAt),
        };
      }
    }
  } catch {
    // Non-fatal if case differs on list query; direct invite ID lookup above is authoritative
  }
  return null;
}

export async function resolveOrProvisionUserProfile(
  fbUser: FirebaseUser
): Promise<AuthSessionUser> {
  const uid = sanitizeFirestoreId(fbUser.uid);
  const existingPromise = inflightProfileResolutions.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<AuthSessionUser> => {
    const email = clampString(fbUser.email || '', 160).toLowerCase();
    const displayName = clampString(fbUser.displayName || email.split('@')[0] || 'Guest', 120);
    const isBootstrappedAdmin =
      fbUser.emailVerified && BOOTSTRAPPED_ADMIN_EMAILS.includes(email);

    const userRef = doc(db, 'users', uid);
    let existingProfileSnap;
    try {
      existingProfileSnap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }

    if (existingProfileSnap.exists()) {
      const data = existingProfileSnap.data();
      if (data.is_active === false) {
        await signOut(auth);
        throw new Error('Your account has been deactivated. Contact Super Admin.');
      }

      if (isBootstrappedAdmin) {
        const adminRef = doc(db, 'admins', uid);
        try {
          const admSnap = await getDoc(adminRef);
          if (!admSnap.exists()) {
            await setDoc(adminRef, { uid, email, createdAt: serverTimestamp() });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
        }
        await ensureInitialFirestoreSeed(uid);
      }

      // If user previously logged in as Customer and Admin later invited their email as Staff/Manager, promote cleanly
      if (data.role === 'customer' && !isBootstrappedAdmin) {
        const matchedInvite = await lookupActiveStaffInvite(fbUser, email);
        if (matchedInvite) {
          const promotePayload: Record<string, unknown> = {
            role: matchedInvite.role,
            branch_id: sanitizeFirestoreId(matchedInvite.branch_id),
            invite_id: matchedInvite.id,
            staff_code: clampString(matchedInvite.staff_code, 40),
            full_name: clampString(matchedInvite.full_name, 120),
            updatedAt: serverTimestamp(),
          };
          if (matchedInvite.mobile) {
            promotePayload.mobile = clampString(matchedInvite.mobile, 20);
          }
          try {
            await updateDoc(userRef, promotePayload);
            return {
              id: uid,
              role: matchedInvite.role,
              full_name: matchedInvite.full_name,
              email: String(data.email || email),
              mobile: matchedInvite.mobile || data.mobile || null,
              address: data.address || null,
              staff_code: matchedInvite.staff_code,
              branch_id: matchedInvite.branch_id,
            };
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
          }
        }
      }

      return {
        id: uid,
        role: data.role as UserRole,
        full_name: String(data.full_name || displayName),
        email: String(data.email || email),
        mobile: data.mobile || null,
        address: data.address || null,
        staff_code: data.staff_code || null,
        branch_id: data.branch_id || 'public',
      };
    }

    // First-time user provisioning
    if (isBootstrappedAdmin) {
      try {
        const admSnap = await getDoc(doc(db, 'admins', uid));
        if (!admSnap.exists()) {
          await setDoc(doc(db, 'admins', uid), {
            uid,
            email,
            createdAt: serverTimestamp(),
          });
        }
        await setDoc(userRef, {
          uid,
          email,
          full_name: displayName,
          role: 'admin',
          branch_id: 'all',
          staff_code: 'ADMIN-001',
          is_active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
      }
      await ensureInitialFirestoreSeed(uid);
      return {
        id: uid,
        role: 'admin',
        full_name: displayName,
        email,
        staff_code: 'ADMIN-001',
        branch_id: 'all',
      };
    }

    // Check if Admin pre-invited this Google email as Manager or Staff
    const matchedInvite = await lookupActiveStaffInvite(fbUser, email);

    const assignedRole: UserRole = matchedInvite ? matchedInvite.role : 'customer';
    const assignedBranch = matchedInvite ? matchedInvite.branch_id : 'public';
    const assignedName = matchedInvite ? matchedInvite.full_name : displayName;

    const newUserPayload: Record<string, unknown> = {
      uid,
      email,
      full_name: clampString(assignedName, 120),
      role: assignedRole,
      branch_id: sanitizeFirestoreId(assignedBranch),
      is_active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (matchedInvite) {
      newUserPayload.invite_id = matchedInvite.id;
      newUserPayload.staff_code = clampString(matchedInvite.staff_code, 40);
      if (matchedInvite.mobile) newUserPayload.mobile = clampString(matchedInvite.mobile, 20);
    }

    try {
      await setDoc(userRef, newUserPayload);
    } catch (err) {
      // If another tab concurrently created the profile between getDoc and setDoc, read and return it
      const retrySnap = await getDoc(userRef).catch(() => null);
      if (retrySnap?.exists()) {
        const d = retrySnap.data();
        return {
          id: uid,
          role: d.role as UserRole,
          full_name: String(d.full_name || assignedName),
          email: String(d.email || email),
          mobile: d.mobile || null,
          address: d.address || null,
          staff_code: d.staff_code || null,
          branch_id: d.branch_id || 'public',
        };
      }
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }

    return {
      id: uid,
      role: assignedRole,
      full_name: assignedName,
      email,
      mobile: matchedInvite?.mobile || null,
      staff_code: matchedInvite?.staff_code || null,
      branch_id: assignedBranch,
    };
  })();

  inflightProfileResolutions.set(uid, run);
  try {
    return await run;
  } finally {
    inflightProfileResolutions.delete(uid);
  }
}

// ============================================================================
// REAL-TIME FIRESTORE LISTENERS (PUBLIC CATALOG + ROLE-SCOPED STREAMS)
// ============================================================================

export function subscribePublicCatalog(callbacks: {
  onBranches: (branches: Branch[]) => void;
  onRooms: (rooms: Room[]) => void;
  onPgRooms: (pgRooms: PgRoom[]) => void;
  onPricing: (pricing: PricingRule[]) => void;
  onReviews: (reviews: GuestReview[]) => void;
  onSettings: (settings: SiteSettings) => void;
  onRoomLocks: (locks: RoomLock[]) => void;
  onSeedStatus?: (seeded: boolean) => void;
  onReady: () => void;
}): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  let loadedCount = 0;
  let branchesInDb = false;
  let roomsInDb = false;
  const markLoaded = () => {
    loadedCount += 1;
    if (loadedCount >= 4) callbacks.onReady();
  };

  unsubs.push(
    onSnapshot(
      query(collection(db, 'branches'), where('is_active', '==', true)),
      (snap) => {
        branchesInDb = !snap.empty;
        callbacks.onSeedStatus?.(branchesInDb && roomsInDb);
        const list: Branch[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            slug: x.slug,
            name: x.name,
            tagline: x.tagline || '',
            address: x.address,
            city: x.city,
            pincode: x.pincode,
            phone: x.phone,
            whatsapp: x.whatsapp,
            email: x.email,
            maps_url: x.maps_url,
            total_standard_rooms: Number(x.total_standard_rooms || 16),
            has_pg: Boolean(x.has_pg),
            is_active: Boolean(x.is_active),
          };
        });
        callbacks.onBranches(list.length > 0 ? list : buildDefaultBranches());
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'branches')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rooms'), where('is_active', '==', true)),
      (snap) => {
        roomsInDb = !snap.empty;
        callbacks.onSeedStatus?.(branchesInDb && roomsInDb);
        const list: Room[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              branch_id: x.branch_id,
              room_number: x.room_number,
              floor: Number(x.floor || 1),
              room_type: x.room_type,
              is_ac: Boolean(x.is_ac),
              max_guests: Number(x.max_guests || 2),
              status: x.status as RoomStatus,
              amenities: Array.isArray(x.amenities) ? x.amenities : [],
              description: x.description || '',
              image_url: x.image_url || null,
              is_active: Boolean(x.is_active),
            };
          })
          .sort((a, b) => a.room_number.localeCompare(b.room_number));
        callbacks.onRooms(list.length > 0 ? list : buildDefaultRooms());
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'pg_rooms'), where('is_active', '==', true)),
      (snap) => {
        const list: PgRoom[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              branch_id: x.branch_id,
              room_number: x.room_number,
              floor: Number(x.floor || 3),
              standard_beds_count: Number(x.standard_beds_count || 3),
              max_extra_beds: Number(x.max_extra_beds || 2),
              extra_beds_enabled: Boolean(x.extra_beds_enabled),
              status: x.status as RoomStatus,
              amenities: Array.isArray(x.amenities) ? x.amenities : [],
              beds: Array.isArray(x.beds) ? x.beds : [],
              image_url: x.image_url || null,
              is_active: Boolean(x.is_active),
            };
          })
          .sort((a, b) => a.room_number.localeCompare(b.room_number));
        callbacks.onPgRooms(list.length > 0 ? list : buildDefaultPgRooms());
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pg_rooms')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'pricing'), where('amount', '>=', 0)),
      (snap) => {
        const list: PricingRule[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            branch_id: x.branch_id,
            category: x.category as PricingCategory,
            label: x.label,
            amount: Number(x.amount || 0),
            is_enabled: Boolean(x.is_enabled),
            updated_at: x.updated_at || tsToIso(x.updatedAt),
          };
        });
        callbacks.onPricing(list.length > 0 ? list : buildDefaultPricing());
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pricing')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'reviews'), where('is_approved', '==', true)),
      (snap) => {
        const list: GuestReview[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              branch_id: x.branch_id,
              customer_name: x.customer_name,
              rating: Number(x.rating || 5),
              comment: x.comment,
              stay_type: x.stay_type,
              is_approved: Boolean(x.is_approved),
              created_by: x.created_by,
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        callbacks.onReviews(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'settings', 'site'),
      (snap) => {
        if (snap.exists()) {
          const x = snap.data();
          callbacks.onSettings({
            brandName: x.brandName || DEFAULT_SITE_SETTINGS.brandName,
            tagline: x.tagline || DEFAULT_SITE_SETTINGS.tagline,
            subtext: x.subtext || DEFAULT_SITE_SETTINGS.subtext,
            supportEmail: x.supportEmail || DEFAULT_SITE_SETTINGS.supportEmail,
            dhankawadiPhone: x.dhankawadiPhone || DEFAULT_SITE_SETTINGS.dhankawadiPhone,
            nahrePhone: x.nahrePhone || DEFAULT_SITE_SETTINGS.nahrePhone,
            checkInTime: x.checkInTime || DEFAULT_SITE_SETTINGS.checkInTime,
            checkOutTime: x.checkOutTime || DEFAULT_SITE_SETTINGS.checkOutTime,
          });
        }
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/site')
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'room_locks'),
        where('status', 'in', ['reserved', 'confirmed', 'checked_in'])
      ),
      (snap) => {
        const locks: RoomLock[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            booking_id: x.booking_id,
            branch_id: x.branch_id,
            room_id: x.room_id,
            slot_key: x.slot_key,
            check_in_at: x.check_in_at,
            check_out_at: x.check_out_at,
            status: x.status,
            created_by: x.created_by,
          };
        });
        callbacks.onRoomLocks(locks);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'room_locks')
    )
  );

  return () => unsubs.forEach((u) => u());
}

export interface OperationsRealtimeState {
  customers: CustomerRecord[];
  bookings: Booking[];
  checkins: CheckinRecord[];
  checkouts: CheckoutRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  dailyReports: DailyReport[];
  users: UserProfileRecord[];
  staffInvites: StaffInviteRecord[];
  priceHistory: PriceHistoryEntry[];
}

export function subscribeRoleOperations(
  user: AuthSessionUser,
  onUpdate: (partial: Partial<OperationsRealtimeState>) => void
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  const branchScope =
    user.role === 'admin' || user.branch_id === 'all' ? null : user.branch_id || null;

  const mapBooking = (id: string, x: Record<string, unknown>): Booking => ({
    id,
    booking_code: String(x.booking_code || id),
    branch_id: String(x.branch_id),
    customer_id: String(x.customer_id),
    customer_uid: (x.customer_uid as string) || null,
    customer_name: String(x.customer_name || ''),
    customer_short_name: String(x.customer_short_name || ''),
    customer_mobile: String(x.customer_mobile || ''),
    booking_type: x.booking_type as BookingType,
    room_id: (x.room_id as string) || null,
    room_number: (x.room_number as string) || null,
    pg_room_id: (x.pg_room_id as string) || null,
    pg_room_number: (x.pg_room_number as string) || null,
    pg_bed_ids: Array.isArray(x.pg_bed_ids) ? (x.pg_bed_ids as string[]) : [],
    pg_bed_codes: Array.isArray(x.pg_bed_codes) ? (x.pg_bed_codes as string[]) : [],
    check_in_at: String(x.check_in_at),
    check_out_at: String(x.check_out_at),
    guests_count: Number(x.guests_count || 1),
    rooms_count: Number(x.rooms_count || 1),
    extra_beds_count: Number(x.extra_beds_count || 0),
    unit_price: Number(x.unit_price || 0),
    extra_bed_unit_price: Number(x.extra_bed_unit_price || 0),
    subtotal_amount:
      x.subtotal_amount !== undefined ? Number(x.subtotal_amount) : undefined,
    coupon_code: (x.coupon_code as string) || null,
    discount_percent:
      x.discount_percent !== undefined ? Number(x.discount_percent) : undefined,
    discount_amount:
      x.discount_amount !== undefined ? Number(x.discount_amount) : undefined,
    total_amount: Number(x.total_amount || 0),
    paid_amount: Number(x.paid_amount || 0),
    remaining_amount: Number(x.remaining_amount || 0),
    payment_method: x.payment_method as PaymentMethod,
    payment_status: x.payment_status as PaymentStatus,
    status: x.status as BookingStatus,
    check_in_status: (x.check_in_status as 'not_checked_in' | 'checked_in') || 'not_checked_in',
    check_out_status:
      (x.check_out_status as 'not_checked_out' | 'checked_out') || 'not_checked_out',
    special_requests: (x.special_requests as string) || null,
    staff_notes: (x.staff_notes as string) || null,
    source: (x.source as 'online' | 'staff_desk' | 'admin') || 'online',
    staff_name: (x.staff_name as string) || null,
    created_by: (x.created_by as string) || null,
    lock_id: (x.lock_id as string) || null,
    created_at: tsToIso(x.createdAt),
  });

  const mapPayment = (id: string, x: Record<string, unknown>): PaymentRecord => ({
    id,
    booking_id: String(x.booking_id),
    booking_code: String(x.booking_code || ''),
    branch_id: String(x.branch_id),
    customer_uid: (x.customer_uid as string) || undefined,
    amount: Number(x.amount || 0),
    method: x.method as PaymentMethod,
    status: x.status as PaymentStatus,
    idempotency_key: (x.idempotency_key as string) || undefined,
    reference_no: (x.reference_no as string) || null,
    is_verified: Boolean(x.is_verified),
    notes: (x.notes as string) || null,
    recorded_by: (x.recorded_by as string) || undefined,
    paid_at: String(x.paid_at || tsToIso(x.createdAt)),
  });

  // Customer listeners (strict owner scope)
  if (user.role === 'customer') {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'bookings'), where('customer_uid', '==', user.id)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapBooking(d.id, d.data()))
            .sort((a, b) => b.created_at.localeCompare(a.created_at));
          onUpdate({ bookings: list });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'payments'), where('customer_uid', '==', user.id)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapPayment(d.id, d.data()))
            .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
          onUpdate({ payments: list });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
      )
    );
    return () => unsubs.forEach((u) => u());
  }

  // Staff / Manager / Admin scoped queries matching Firestore rules
  const scopedQuery = (colName: string) =>
    branchScope
      ? query(collection(db, colName), where('branch_id', '==', branchScope))
      : collection(db, colName);

  unsubs.push(
    onSnapshot(
      scopedQuery('bookings'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapBooking(d.id, d.data()))
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        onUpdate({ bookings: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
    )
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('customers'),
      (snap) => {
        const list: CustomerRecord[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              owner_uid: x.owner_uid || null,
              branch_id: x.branch_id,
              full_name: x.full_name,
              short_name: x.short_name,
              mobile: x.mobile,
              email: x.email || null,
              address: x.address || null,
              aadhaar_last4: x.aadhaar_last4 || null,
              aadhaar_masked: x.aadhaar_masked || null,
              created_by: x.created_by || null,
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        onUpdate({ customers: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    )
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('checkins'),
      (snap) => {
        const list: CheckinRecord[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              booking_id: x.booking_id,
              booking_code: x.booking_code,
              branch_id: x.branch_id,
              room_id: x.room_id || null,
              room_number: x.room_number || null,
              customer_id: x.customer_id,
              customer_name: x.customer_name,
              id_verified: Boolean(x.id_verified),
              notes: x.notes || null,
              checked_in_by: x.checked_in_by,
              checked_in_by_name: x.checked_in_by_name,
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        onUpdate({ checkins: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'checkins')
    )
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('checkouts'),
      (snap) => {
        const list: CheckoutRecord[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              booking_id: x.booking_id,
              booking_code: x.booking_code,
              branch_id: x.branch_id,
              room_id: x.room_id || null,
              room_number: x.room_number || null,
              customer_id: x.customer_id,
              customer_name: x.customer_name,
              final_settled_amount: Number(x.final_settled_amount || 0),
              room_condition: x.room_condition || 'needs_cleaning',
              notes: x.notes || null,
              checked_out_by: x.checked_out_by,
              checked_out_by_name: x.checked_out_by_name,
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        onUpdate({ checkouts: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'checkouts')
    )
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('payments'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapPayment(d.id, d.data()))
          .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
        onUpdate({ payments: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
    )
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('expenses'),
      (snap) => {
        const list: ExpenseRecord[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              branch_id: x.branch_id,
              category: x.category,
              description: x.description,
              amount: Number(x.amount || 0),
              expense_date: x.expense_date,
              payment_method: x.payment_method,
              recorded_by: x.recorded_by,
              recorded_by_name: x.recorded_by_name,
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
        onUpdate({ expenses: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
    )
  );

  unsubs.push(
    onSnapshot(
      scopedQuery('daily_reports'),
      (snap) => {
        const list: DailyReport[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              branch_id: x.branch_id,
              branch_name: x.branch_name,
              report_date: x.report_date,
              total_bookings: Number(x.total_bookings || 0),
              total_checkins: Number(x.total_checkins || 0),
              total_checkouts: Number(x.total_checkouts || 0),
              cash_total: Number(x.cash_total || 0),
              upi_total: Number(x.upi_total || 0),
              oyo_total: Number(x.oyo_total || 0),
              other_total: Number(x.other_total || 0),
              total_collected: Number(x.total_collected || 0),
              total_expenses: Number(x.total_expenses || 0),
              net_profit: Number(x.net_profit || 0),
              notes: x.notes || null,
              generated_by: x.generated_by,
              generated_by_name: x.generated_by_name,
              created_at: tsToIso(x.createdAt),
            };
          })
          .sort((a, b) => b.report_date.localeCompare(a.report_date));
        onUpdate({ dailyReports: list });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'daily_reports')
    )
  );

  if (user.role === 'manager' || user.role === 'admin') {

    unsubs.push(
      onSnapshot(
        scopedQuery('users'),
        (snap) => {
          const list: UserProfileRecord[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              uid: d.id,
              email: x.email,
              full_name: x.full_name,
              role: x.role,
              branch_id: x.branch_id,
              staff_code: x.staff_code || null,
              mobile: x.mobile || null,
              address: x.address || null,
              is_active: Boolean(x.is_active),
              created_at: tsToIso(x.createdAt),
            };
          });
          onUpdate({ users: list });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );
  }

  if (user.role === 'admin') {
    unsubs.push(
      onSnapshot(
        collection(db, 'staff_invites'),
        (snap) => {
          const list: StaffInviteRecord[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              email: x.email,
              full_name: x.full_name,
              staff_code: x.staff_code,
              role: x.role,
              branch_id: x.branch_id,
              mobile: x.mobile || null,
              is_active: Boolean(x.is_active),
              created_by: x.created_by,
              created_at: tsToIso(x.createdAt),
            };
          });
          onUpdate({ staffInvites: list });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'staff_invites')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'price_history'),
        (snap) => {
          const list: PriceHistoryEntry[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                pricing_id: x.pricing_id,
                branch_id: x.branch_id,
                category: x.category,
                old_price: Number(x.old_price || 0),
                new_price: Number(x.new_price || 0),
                reason: x.reason,
                updated_by: x.updated_by,
                updated_by_name: x.updated_by_name,
                created_at: tsToIso(x.createdAt),
              };
            })
            .sort((a, b) => b.created_at.localeCompare(a.created_at));
          onUpdate({ priceHistory: list });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'price_history')
      )
    );
  }

  return () => unsubs.forEach((u) => u());
}

// ============================================================================
// ATOMIC TRANSACTIONS (DUPLICATE BOOKING & DUPLICATE PAYMENT PREVENTION)
// ============================================================================

export async function createBookingAtomic(params: {
  actor: AuthSessionUser;
  branchId: string;
  customerName: string;
  mobile: string;
  email?: string;
  address?: string;
  aadhaar?: string;
  bookingType: BookingType;
  roomId?: string | null;
  roomNumber?: string | null;
  pgRoomId?: string | null;
  pgRoomNumber?: string | null;
  pgBedIds?: string[];
  pgBedCodes?: string[];
  pgFullRoom?: boolean;
  checkInDate: string;
  checkInTime?: string;
  checkOutDate?: string;
  guestsCount: number;
  extraBedsCount: number;
  paymentMethod: PaymentMethod;
  advancePaid: number;
  paymentReference?: string;
  specialRequests?: string;
  staffNotes?: string;
  source: 'online' | 'staff_desk' | 'admin';
  pricingRules: PricingRule[];
  existingRoomLocks: RoomLock[];
  submissionNonce: string;
}): Promise<Booking> {
  const {
    actor,
    branchId,
    customerName,
    mobile,
    email,
    address,
    aadhaar,
    bookingType,
    roomId,
    roomNumber,
    pgRoomId,
    pgRoomNumber,
    pgBedIds = [],
    pgBedCodes = [],
    pgFullRoom = false,
    checkInDate,
    checkInTime,
    checkOutDate,
    guestsCount,
    extraBedsCount,
    paymentMethod,
    advancePaid,
    paymentReference,
    specialRequests,
    staffNotes,
    source,
    pricingRules,
    existingRoomLocks,
    submissionNonce,
  } = params;

  const cleanName = clampString(customerName, 120);
  const cleanMobile = clampString(mobile, 20);
  if (cleanName.length < 1) throw new Error('Guest full name is required.');
  if (cleanMobile.length < 7) throw new Error('Valid mobile number (7+ digits) is required.');

  const { checkInAt, checkOutAt, nightsOrUnits } = computeStayWindow({
    bookingType,
    checkInDate,
    checkInTime,
    checkOutDate,
  });

  const branchPricing = pricingRules.filter((p) => p.branch_id === branchId);
  const quote = calculateBookingQuote({
    bookingType,
    pricingRules: branchPricing,
    nightsOrUnits,
    selectedBedsCount: Math.max(1, pgBedIds.length),
    extraBedsCount,
    pgFullRoom,
  });

  const targetLockRoomId = bookingType === 'pg' ? pgRoomId || 'pg-room-1' : roomId || '';
  if (!targetLockRoomId) {
    throw new Error('Please select an available room.');
  }

  // Pre-transaction overlap check against live room_locks
  if (hasRoomLockCollision(targetLockRoomId, checkInAt, checkOutAt, existingRoomLocks)) {
    throw new Error('Room is already reserved for the selected dates/time. Please choose another room.');
  }

  const sanitizedAadhaar = sanitizeAadhaar(aadhaar);
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const branchTag = branchId === DEFAULT_BRANCH_IDS.nahre ? 'NAH' : 'DKW';
  const dateTag = checkInDate.replace(/-/g, '');
  const bookingId = sanitizeFirestoreId(`bk_${branchTag}_${dateTag}_${Date.now()}_${suffix}`);
  const bookingCode = sanitizeFirestoreId(`BLI-${branchTag}-${dateTag.slice(2)}-${suffix}`);
  const customerId = sanitizeFirestoreId(`cust_${branchTag}_${Date.now()}_${suffix}`);
  const lockId = buildRoomLockId({
    roomId: targetLockRoomId,
    checkInAt,
    checkOutAt,
  });

  const cleanAdvance = Math.max(0, Math.min(Number(advancePaid || 0), quote.totalAmount));
  const remainingAmount = Number(Math.max(0, quote.totalAmount - cleanAdvance).toFixed(2));
  const paymentStatus: PaymentStatus =
    cleanAdvance <= 0
      ? 'pending'
      : remainingAmount <= 0.01
      ? 'paid'
      : 'partially_paid';

  const paymentId = sanitizeFirestoreId(`pay_${bookingId}_init`);
  const paymentIdempotencyKey = buildPaymentIdempotencyKey({
    bookingId,
    method: paymentMethod,
    amount: cleanAdvance,
    referenceNo: paymentReference,
    submissionSalt: submissionNonce,
  });

  const customerPayload: Record<string, unknown> = {
    id: customerId,
    branch_id: sanitizeFirestoreId(branchId),
    owner_uid: sanitizeFirestoreId(actor.id),
    full_name: cleanName,
    short_name: clampString(toShortCustomerName(cleanName), 60),
    mobile: cleanMobile,
    created_by: sanitizeFirestoreId(actor.id),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (email?.trim()) customerPayload.email = clampString(email, 160);
  if (address?.trim()) customerPayload.address = clampString(address, 300);
  if (sanitizedAadhaar.last4) customerPayload.aadhaar_last4 = sanitizedAadhaar.last4;
  if (sanitizedAadhaar.masked) customerPayload.aadhaar_masked = sanitizedAadhaar.masked;

  const bookingPayload: Record<string, unknown> = {
    id: bookingId,
    booking_code: bookingCode,
    branch_id: sanitizeFirestoreId(branchId),
    customer_id: customerId,
    customer_uid: sanitizeFirestoreId(actor.id),
    customer_name: cleanName,
    customer_short_name: clampString(toShortCustomerName(cleanName), 60),
    customer_mobile: cleanMobile,
    booking_type: bookingType,
    check_in_at: checkInAt,
    check_out_at: checkOutAt,
    guests_count: Math.max(1, Math.min(20, Number(guestsCount || 1))),
    rooms_count: 1,
    extra_beds_count: Math.max(0, Math.min(5, Number(extraBedsCount || 0))),
    unit_price: quote.unitPrice,
    extra_bed_unit_price: quote.extraBedUnitPrice,
    subtotal_amount: quote.subtotalAmount,
    discount_percent: quote.discountPercent,
    discount_amount: quote.discountAmount,
    total_amount: quote.totalAmount,
    paid_amount: cleanAdvance,
    remaining_amount: remainingAmount,
    payment_method: paymentMethod,
    payment_status: paymentStatus,
    status: 'confirmed',
    check_in_status: 'not_checked_in',
    check_out_status: 'not_checked_out',
    source,
    created_by: sanitizeFirestoreId(actor.id),
    staff_name: clampString(actor.full_name, 120),
    lock_id: lockId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (quote.couponCode) {
    bookingPayload.coupon_code = clampString(quote.couponCode, 40);
  }
  if (bookingType !== 'pg' && roomId) {
    bookingPayload.room_id = sanitizeFirestoreId(roomId);
    if (roomNumber) bookingPayload.room_number = clampString(roomNumber, 20);
  }
  if (bookingType === 'pg' && pgRoomId) {
    bookingPayload.pg_room_id = sanitizeFirestoreId(pgRoomId);
    if (pgRoomNumber) bookingPayload.pg_room_number = clampString(pgRoomNumber, 20);
    if (pgBedIds.length > 0) bookingPayload.pg_bed_ids = pgBedIds.slice(0, 6);
    if (pgBedCodes.length > 0) bookingPayload.pg_bed_codes = pgBedCodes.slice(0, 6);
  }
  if (specialRequests?.trim()) {
    bookingPayload.special_requests = clampString(specialRequests, 400);
  }
  if (staffNotes?.trim()) {
    bookingPayload.staff_notes = clampString(staffNotes, 400);
  }

  const lockPayload = {
    id: lockId,
    booking_id: bookingId,
    branch_id: sanitizeFirestoreId(branchId),
    room_id: sanitizeFirestoreId(targetLockRoomId),
    slot_key: clampString(`${targetLockRoomId}_${checkInDate}_${checkInTime || '1200'}`, 100),
    check_in_at: checkInAt,
    check_out_at: checkOutAt,
    status: 'confirmed',
    created_by: sanitizeFirestoreId(actor.id),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const lockRef = doc(db, 'room_locks', lockId);
      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists() && lockSnap.data().status !== 'released') {
        throw new Error(
          'Duplicate booking prevented: this room is already booked for the selected slot.'
        );
      }

      if (cleanAdvance > 0) {
        const payLockRef = doc(db, 'payment_locks', paymentIdempotencyKey);
        const payLockSnap = await tx.get(payLockRef);
        if (payLockSnap.exists()) {
          throw new Error('Duplicate payment detected for this reservation.');
        }

        const paymentPayload: Record<string, unknown> = {
          id: paymentId,
          booking_id: bookingId,
          booking_code: bookingCode,
          branch_id: sanitizeFirestoreId(branchId),
          customer_uid: sanitizeFirestoreId(actor.id),
          amount: cleanAdvance,
          method: paymentMethod,
          status: paymentStatus,
          idempotency_key: paymentIdempotencyKey,
          is_verified: true,
          recorded_by: sanitizeFirestoreId(actor.id),
          paid_at: new Date().toISOString(),
          createdAt: serverTimestamp(),
        };
        if (paymentReference?.trim()) {
          paymentPayload.reference_no = clampString(paymentReference, 80);
        }

        tx.set(payLockRef, {
          id: paymentIdempotencyKey,
          payment_id: paymentId,
          booking_id: bookingId,
          branch_id: sanitizeFirestoreId(branchId),
          created_by: sanitizeFirestoreId(actor.id),
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'payments', paymentId), paymentPayload);
      }

      tx.set(doc(db, 'customers', customerId), customerPayload);
      tx.set(lockRef, lockPayload);
      tx.set(doc(db, 'bookings', bookingId), bookingPayload);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Duplicate booking') || err.message.includes('Duplicate payment'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `bookings/${bookingId}`);
  }

  return {
    id: bookingId,
    booking_code: bookingCode,
    branch_id: branchId,
    customer_id: customerId,
    customer_uid: actor.id,
    customer_name: cleanName,
    customer_short_name: toShortCustomerName(cleanName),
    customer_mobile: cleanMobile,
    booking_type: bookingType,
    room_id: bookingType !== 'pg' ? roomId || null : null,
    room_number: bookingType !== 'pg' ? roomNumber || null : null,
    pg_room_id: bookingType === 'pg' ? pgRoomId || null : null,
    pg_room_number: bookingType === 'pg' ? pgRoomNumber || null : null,
    pg_bed_ids: pgBedIds,
    pg_bed_codes: pgBedCodes,
    check_in_at: checkInAt,
    check_out_at: checkOutAt,
    guests_count: guestsCount,
    rooms_count: 1,
    extra_beds_count: extraBedsCount,
    unit_price: quote.unitPrice,
    extra_bed_unit_price: quote.extraBedUnitPrice,
    subtotal_amount: quote.subtotalAmount,
    coupon_code: quote.couponCode,
    discount_percent: quote.discountPercent,
    discount_amount: quote.discountAmount,
    total_amount: quote.totalAmount,
    paid_amount: cleanAdvance,
    remaining_amount: remainingAmount,
    payment_method: paymentMethod,
    payment_status: paymentStatus,
    status: 'confirmed',
    check_in_status: 'not_checked_in',
    check_out_status: 'not_checked_out',
    special_requests: specialRequests || null,
    staff_notes: staffNotes || null,
    source,
    staff_name: actor.full_name,
    lock_id: lockId,
    created_at: new Date().toISOString(),
  };
}

export async function recordPaymentAtomic(params: {
  booking: Booking;
  amount: number;
  method: PaymentMethod;
  referenceNo?: string;
  notes?: string;
  actor: AuthSessionUser;
  submissionSalt: string;
}): Promise<void> {
  const { booking, amount, method, referenceNo, notes, actor, submissionSalt } = params;
  const cleanAmount = Number(Number(amount).toFixed(2));
  if (!(cleanAmount > 0)) {
    throw new Error('Payment amount must be greater than ₹0.');
  }

  const idempotencyKey = buildPaymentIdempotencyKey({
    bookingId: booking.id,
    method,
    amount: cleanAmount,
    referenceNo,
    submissionSalt,
  });
  const paymentId = sanitizeFirestoreId(`pay_${booking.id}_${Date.now()}`);

  try {
    await runTransaction(db, async (tx) => {
      const payLockRef = doc(db, 'payment_locks', idempotencyKey);
      const bookingRef = doc(db, 'bookings', booking.id);

      const [payLockSnap, bookingSnap] = await Promise.all([
        tx.get(payLockRef),
        tx.get(bookingRef),
      ]);

      if (payLockSnap.exists()) {
        throw new Error(
          'Duplicate payment prevented: this exact payment transaction has already been recorded.'
        );
      }
      if (!bookingSnap.exists()) {
        throw new Error('Target booking record does not exist.');
      }

      const bData = bookingSnap.data();
      if (bData.status === 'cancelled' || bData.status === 'no_show') {
        throw new Error('Cannot record payment for a cancelled booking.');
      }

      const currentPaid = Number(bData.paid_amount || 0);
      const totalAmount = Number(bData.total_amount || 0);
      const nextPaid = Number((currentPaid + cleanAmount).toFixed(2));
      if (nextPaid > totalAmount + 0.01) {
        throw new Error(
          `Payment exceeds remaining balance (₹${Math.max(0, totalAmount - currentPaid)}).`
        );
      }

      const nextRemaining = Number(Math.max(0, totalAmount - nextPaid).toFixed(2));
      const nextStatus: PaymentStatus = nextRemaining <= 0.01 ? 'paid' : 'partially_paid';

      const paymentPayload: Record<string, unknown> = {
        id: paymentId,
        booking_id: booking.id,
        booking_code: booking.booking_code,
        branch_id: booking.branch_id,
        customer_uid: String(bData.customer_uid || actor.id),
        amount: cleanAmount,
        method,
        status: nextStatus,
        idempotency_key: idempotencyKey,
        is_verified: true,
        recorded_by: sanitizeFirestoreId(actor.id),
        paid_at: new Date().toISOString(),
        createdAt: serverTimestamp(),
      };
      if (referenceNo?.trim()) paymentPayload.reference_no = clampString(referenceNo, 80);
      if (notes?.trim()) paymentPayload.notes = clampString(notes, 300);

      tx.set(payLockRef, {
        id: idempotencyKey,
        payment_id: paymentId,
        booking_id: booking.id,
        branch_id: booking.branch_id,
        created_by: sanitizeFirestoreId(actor.id),
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'payments', paymentId), paymentPayload);
      tx.update(bookingRef, {
        paid_amount: nextPaid,
        remaining_amount: nextRemaining,
        payment_status: nextStatus,
        payment_method: method,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Duplicate payment') ||
        err.message.includes('exceeds') ||
        err.message.includes('cancelled'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function performCheckInAtomic(params: {
  booking: Booking;
  idVerified: boolean;
  notes?: string;
  actor: AuthSessionUser;
}): Promise<void> {
  const { booking, idVerified, notes, actor } = params;
  const checkinId = sanitizeFirestoreId(`ci_${booking.id}_${Date.now()}`);

  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', booking.id);
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) throw new Error('Booking not found.');
      const bData = bSnap.data();
      if (bData.status === 'checked_in' || bData.check_in_status === 'checked_in') {
        throw new Error('Guest is already checked in for this booking.');
      }
      if (bData.status === 'cancelled' || bData.status === 'checked_out') {
        throw new Error('Cannot check in a cancelled or checked-out booking.');
      }

      const payload: Record<string, unknown> = {
        id: checkinId,
        booking_id: booking.id,
        booking_code: booking.booking_code,
        branch_id: booking.branch_id,
        customer_id: booking.customer_id,
        customer_name: clampString(booking.customer_name || 'Guest', 120),
        id_verified: Boolean(idVerified),
        checked_in_by: sanitizeFirestoreId(actor.id),
        checked_in_by_name: clampString(actor.full_name, 120),
        createdAt: serverTimestamp(),
      };
      if (booking.room_id) payload.room_id = booking.room_id;
      if (booking.room_number) payload.room_number = booking.room_number;
      if (notes?.trim()) payload.notes = clampString(notes, 300);

      tx.set(doc(db, 'checkins', checkinId), payload);
      tx.update(bookingRef, {
        status: 'checked_in',
        check_in_status: 'checked_in',
        updatedAt: serverTimestamp(),
      });

      if (bData.lock_id) {
        tx.update(doc(db, 'room_locks', String(bData.lock_id)), {
          status: 'checked_in',
          updatedAt: serverTimestamp(),
        });
      }
      if (booking.room_id) {
        tx.update(doc(db, 'rooms', booking.room_id), {
          status: 'occupied',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already checked in')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `checkins/${checkinId}`);
  }
}

export async function performCheckOutAtomic(params: {
  booking: Booking;
  roomCondition: 'clean' | 'needs_cleaning' | 'maintenance';
  notes?: string;
  actor: AuthSessionUser;
}): Promise<void> {
  const { booking, roomCondition, notes, actor } = params;
  const checkoutId = sanitizeFirestoreId(`co_${booking.id}_${Date.now()}`);

  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', booking.id);
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) throw new Error('Booking not found.');
      const bData = bSnap.data();
      if (bData.status === 'checked_out' || bData.check_out_status === 'checked_out') {
        throw new Error('Guest is already checked out for this booking.');
      }
      if (bData.status !== 'checked_in') {
        throw new Error('Guest must be checked in before check-out can be recorded.');
      }

      const payload: Record<string, unknown> = {
        id: checkoutId,
        booking_id: booking.id,
        booking_code: booking.booking_code,
        branch_id: booking.branch_id,
        customer_id: booking.customer_id,
        customer_name: clampString(booking.customer_name || 'Guest', 120),
        final_settled_amount: Number(bData.paid_amount || 0),
        room_condition: roomCondition,
        checked_out_by: sanitizeFirestoreId(actor.id),
        checked_out_by_name: clampString(actor.full_name, 120),
        createdAt: serverTimestamp(),
      };
      if (booking.room_id) payload.room_id = booking.room_id;
      if (booking.room_number) payload.room_number = booking.room_number;
      if (notes?.trim()) payload.notes = clampString(notes, 300);

      tx.set(doc(db, 'checkouts', checkoutId), payload);
      tx.update(bookingRef, {
        status: 'checked_out',
        check_out_status: 'checked_out',
        updatedAt: serverTimestamp(),
      });

      if (bData.lock_id) {
        tx.update(doc(db, 'room_locks', String(bData.lock_id)), {
          status: 'released',
          updatedAt: serverTimestamp(),
        });
      }
      if (booking.room_id) {
        const nextRoomStatus: RoomStatus =
          roomCondition === 'clean'
            ? 'available'
            : roomCondition === 'needs_cleaning'
            ? 'cleaning'
            : 'maintenance';
        tx.update(doc(db, 'rooms', booking.room_id), {
          status: nextRoomStatus,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already checked out')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `checkouts/${checkoutId}`);
  }
}

export async function cancelBookingAtomic(booking: Booking): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', booking.id);
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) return;
      const bData = bSnap.data();

      tx.update(bookingRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      if (bData.lock_id) {
        tx.update(doc(db, 'room_locks', String(bData.lock_id)), {
          status: 'released',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

// ============================================================================
// EXPENSES, DAILY REPORTS, PRICING, ROOMS, STAFF/MANAGERS, SETTINGS, REVIEWS
// ============================================================================

export async function createExpenseRecord(params: {
  branchId: string;
  category: ExpenseRecord['category'];
  description: string;
  amount: number;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  actor: AuthSessionUser;
}): Promise<void> {
  const expenseId = sanitizeFirestoreId(`exp_${params.branchId}_${Date.now()}`);
  try {
    await setDoc(doc(db, 'expenses', expenseId), {
      id: expenseId,
      branch_id: sanitizeFirestoreId(params.branchId),
      category: params.category,
      description: clampString(params.description, 240),
      amount: Number(params.amount),
      expense_date: clampString(params.expenseDate, 20),
      payment_method: params.paymentMethod,
      recorded_by: sanitizeFirestoreId(params.actor.id),
      recorded_by_name: clampString(params.actor.full_name, 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${expenseId}`);
  }
}

export async function generateAndSaveDailyReport(params: {
  branch: Branch;
  reportDate: string;
  bookings: Booking[];
  checkins: CheckinRecord[];
  checkouts: CheckoutRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  notes?: string;
  actor: AuthSessionUser;
}): Promise<DailyReport> {
  const agg = aggregateDailyReport({
    branchId: params.branch.id,
    branchName: params.branch.name,
    reportDate: params.reportDate,
    bookings: params.bookings,
    checkins: params.checkins,
    checkouts: params.checkouts,
    payments: params.payments,
    expenses: params.expenses,
  });

  const reportRef = doc(db, 'daily_reports', agg.id);
  try {
    const existing = await getDoc(reportRef);
    const payload: Record<string, unknown> = {
      ...agg,
      generated_by: sanitizeFirestoreId(params.actor.id),
      generated_by_name: clampString(params.actor.full_name, 120),
      updatedAt: serverTimestamp(),
    };
    if (params.notes?.trim()) payload.notes = clampString(params.notes, 400);

    if (existing.exists()) {
      payload.createdAt = existing.data().createdAt;
      await setDoc(reportRef, payload);
    } else {
      payload.createdAt = serverTimestamp();
      await setDoc(reportRef, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `daily_reports/${agg.id}`);
  }

  return {
    ...agg,
    notes: params.notes || null,
    generated_by: params.actor.id,
    generated_by_name: params.actor.full_name,
    created_at: new Date().toISOString(),
  };
}

export async function updateRoomStatusInFirestore(
  roomId: string,
  status: RoomStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export async function createRoomInFirestore(params: {
  branchId: string;
  roomNumber: string;
  floor: number;
  roomType: string;
  isAc: boolean;
  maxGuests: number;
}): Promise<void> {
  const roomId = sanitizeFirestoreId(
    `room_${params.branchId === DEFAULT_BRANCH_IDS.nahre ? 'nah' : 'dkw'}_${params.roomNumber}`
  );
  try {
    await setDoc(doc(db, 'rooms', roomId), {
      id: roomId,
      branch_id: sanitizeFirestoreId(params.branchId),
      room_number: clampString(params.roomNumber, 20),
      floor: Math.max(0, Math.min(20, Number(params.floor || 1))),
      room_type: clampString(params.roomType, 80),
      is_ac: Boolean(params.isAc),
      max_guests: Math.max(1, Math.min(10, Number(params.maxGuests || 2))),
      status: 'available',
      amenities: params.isAc
        ? ['Split AC', 'High-Speed Wi-Fi', 'Smart TV', 'Hot Water']
        : ['Ceiling Fan', 'High-Speed Wi-Fi', 'TV', 'Hot Water'],
      description: 'Clean private lodge room maintained by Blossom Inn housekeeping.',
      image_url: BLOSSOM_GALLERY_ASSETS[1].public_url,
      is_active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}`);
  }
}

export async function togglePgExtraBedsInFirestore(pgRoom: PgRoom): Promise<void> {
  try {
    await updateDoc(doc(db, 'pg_rooms', pgRoom.id), {
      extra_beds_enabled: !pgRoom.extra_beds_enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pg_rooms/${pgRoom.id}`);
  }
}

export async function updatePricingInFirestore(params: {
  rule: PricingRule;
  newAmount: number;
  isEnabled: boolean;
  reason: string;
  actor: AuthSessionUser;
}): Promise<void> {
  const { rule, newAmount, isEnabled, reason, actor } = params;
  const cleanAmt = Math.max(0, Number(newAmount));
  const historyId = sanitizeFirestoreId(`ph_${rule.id}_${Date.now()}`);

  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'pricing', rule.id), {
        amount: cleanAmt,
        is_enabled: isEnabled,
        updated_at: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'price_history', historyId), {
        id: historyId,
        pricing_id: rule.id,
        branch_id: rule.branch_id,
        category: rule.category,
        old_price: Number(rule.amount),
        new_price: cleanAmt,
        reason: clampString(reason || 'Admin rate adjustment', 240),
        updated_by: sanitizeFirestoreId(actor.id),
        updated_by_name: clampString(actor.full_name, 120),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pricing/${rule.id}`);
  }
}

export async function createStaffOrManagerInvite(params: {
  email: string;
  fullName: string;
  staffCode: string;
  role: 'manager' | 'staff';
  branchId: string;
  mobile?: string;
  actor: AuthSessionUser;
}): Promise<void> {
  const cleanEmail = clampString(params.email, 160).toLowerCase();
  const inviteId = await emailToInviteId(cleanEmail);
  const payload: Record<string, unknown> = {
    id: inviteId,
    email: cleanEmail,
    full_name: clampString(params.fullName, 120),
    staff_code: clampString(params.staffCode, 40),
    role: params.role,
    branch_id: sanitizeFirestoreId(params.branchId),
    is_active: true,
    created_by: sanitizeFirestoreId(params.actor.id),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.mobile?.trim()) payload.mobile = clampString(params.mobile, 20);

  try {
    await setDoc(doc(db, 'staff_invites', inviteId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff_invites/${inviteId}`);
  }
}

export async function toggleStaffInviteActive(invite: StaffInviteRecord): Promise<void> {
  try {
    await updateDoc(doc(db, 'staff_invites', invite.id), {
      is_active: !invite.is_active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_invites/${invite.id}`);
  }
}

export async function deleteStaffInvite(inviteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff_invites', inviteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff_invites/${inviteId}`);
  }
}

export async function updateUserRoleOrActive(params: {
  user: UserProfileRecord;
  role?: UserRole;
  branchId?: string;
  isActive?: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', params.user.uid), {
      role: params.role ?? params.user.role,
      branch_id: sanitizeFirestoreId(params.branchId ?? params.user.branch_id),
      is_active: params.isActive ?? params.user.is_active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.user.uid}`);
  }
}

export async function updateBranchInFirestore(params: {
  branchId: string;
  name: string;
  phone: string;
  address: string;
  mapsUrl: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'branches', params.branchId), {
      name: clampString(params.name, 120),
      phone: clampString(params.phone, 25),
      address: clampString(params.address, 300),
      maps_url: clampString(params.mapsUrl, 350),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `branches/${params.branchId}`);
  }
}

export async function updateSiteSettingsInFirestore(
  next: SiteSettings
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'site'), {
      brandName: clampString(next.brandName, 100),
      tagline: clampString(next.tagline, 200),
      subtext: clampString(next.subtext, 260),
      supportEmail: clampString(next.supportEmail, 160),
      dhankawadiPhone: clampString(next.dhankawadiPhone, 25),
      nahrePhone: clampString(next.nahrePhone, 25),
      checkInTime: clampString(next.checkInTime, 30),
      checkOutTime: clampString(next.checkOutTime, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/site');
  }
}

export async function submitReviewInFirestore(params: {
  branchId: string;
  customerName: string;
  rating: number;
  comment: string;
  stayType: string;
  actorUid: string;
}): Promise<void> {
  const reviewId = sanitizeFirestoreId(`rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  try {
    await setDoc(doc(db, 'reviews', reviewId), {
      id: reviewId,
      branch_id: sanitizeFirestoreId(params.branchId),
      customer_name: clampString(params.customerName, 80),
      rating: Math.max(1, Math.min(5, Number(params.rating || 5))),
      comment: clampString(params.comment, 500),
      stay_type: clampString(params.stayType, 60),
      is_approved: true,
      created_by: sanitizeFirestoreId(params.actorUid),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}
