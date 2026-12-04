export type UserRole = 'admin' | 'manager' | 'staff' | 'customer';
export type BranchSlug = 'dhankawadi' | 'nahre';
export type RoomStatus = 'available' | 'occupied' | 'reserved' | 'cleaning' | 'maintenance';
export type BookingType = 'three_hour' | 'full_day' | 'pg';
export type BookingStatus =
  | 'pending'
  | 'reserved'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'no_show';
export type PaymentMethod = 'cash' | 'upi' | 'oyo' | 'other' | 'online';
export type PaymentStatus = 'pending' | 'partially_paid' | 'paid' | 'failed' | 'refunded';
export type PricingCategory =
  | 'standard_full_day'
  | 'standard_three_hour'
  | 'extra_bed'
  | 'pg_room'
  | 'pg_bed'
  | 'pg_extra_bed';

export interface Branch {
  id: string;
  slug: BranchSlug;
  name: string;
  tagline: string;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  whatsapp: string;
  email: string;
  maps_url: string;
  total_standard_rooms: number;
  has_pg: boolean;
  is_active: boolean;
}

export interface Room {
  id: string;
  branch_id: string;
  room_number: string;
  floor: number;
  room_type: string;
  is_ac: boolean;
  max_guests: number;
  status: RoomStatus;
  amenities: string[];
  description: string;
  image_url?: string | null;
  is_active: boolean;
}

export interface PgBed {
  id: string;
  pg_room_id: string;
  branch_id: string;
  bed_code: string;
  is_extra_bed: boolean;
  is_permitted: boolean;
  status: RoomStatus;
}

export interface PgRoom {
  id: string;
  branch_id: string;
  room_number: string;
  floor: number;
  standard_beds_count: number;
  max_extra_beds: number;
  extra_beds_enabled: boolean;
  status: RoomStatus;
  amenities: string[];
  image_url?: string | null;
  is_active: boolean;
  beds?: PgBed[];
}

export interface PricingRule {
  id: string;
  branch_id: string;
  category: PricingCategory;
  label: string;
  amount: number;
  is_enabled: boolean;
  updated_at: string;
}

export interface PriceHistoryEntry {
  id: string;
  pricing_id: string;
  branch_id: string;
  category: PricingCategory;
  old_price: number;
  new_price: number;
  reason: string;
  updated_by?: string;
  updated_by_name: string;
  created_at: string;
}

export interface CustomerRecord {
  id: string;
  profile_id?: string | null;
  owner_uid?: string | null;
  branch_id: string;
  full_name: string;
  short_name: string;
  mobile: string;
  email?: string | null;
  address?: string | null;
  aadhaar_last4?: string | null;
  aadhaar_masked?: string | null;
  created_by?: string | null;
  created_by_staff_id?: string | null;
  created_at: string;
}

export interface Booking {
  id: string;
  booking_code: string;
  branch_id: string;
  customer_id: string;
  customer_uid?: string | null;
  customer_profile_id?: string | null;
  customer_name?: string;
  customer_short_name?: string;
  customer_mobile?: string;
  booking_type: BookingType;
  room_id?: string | null;
  room_number?: string | null;
  pg_room_id?: string | null;
  pg_room_number?: string | null;
  pg_bed_ids?: string[];
  pg_bed_codes?: string[];
  check_in_at: string;
  check_out_at: string;
  guests_count: number;
  rooms_count: number;
  extra_beds_count: number;
  unit_price: number;
  extra_bed_unit_price: number;
  subtotal_amount?: number;
  coupon_code?: string | null;
  discount_percent?: number;
  discount_amount?: number;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  status: BookingStatus;
  check_in_status: 'not_checked_in' | 'checked_in';
  check_out_status: 'not_checked_out' | 'checked_out';
  special_requests?: string | null;
  staff_notes?: string | null;
  source: 'online' | 'staff_desk' | 'admin';
  staff_id?: string | null;
  staff_name?: string | null;
  created_by?: string | null;
  lock_id?: string | null;
  created_at: string;
}

export interface RoomLock {
  id: string;
  booking_id: string;
  branch_id: string;
  room_id: string;
  slot_key: string;
  check_in_at: string;
  check_out_at: string;
  status: 'reserved' | 'confirmed' | 'checked_in' | 'released';
  created_by: string;
}

export interface CheckinRecord {
  id: string;
  booking_id: string;
  booking_code: string;
  branch_id: string;
  room_id?: string | null;
  room_number?: string | null;
  customer_id: string;
  customer_name: string;
  id_verified: boolean;
  notes?: string | null;
  checked_in_by: string;
  checked_in_by_name: string;
  created_at: string;
}

export interface CheckoutRecord {
  id: string;
  booking_id: string;
  booking_code: string;
  branch_id: string;
  room_id?: string | null;
  room_number?: string | null;
  customer_id: string;
  customer_name: string;
  final_settled_amount: number;
  room_condition: 'clean' | 'needs_cleaning' | 'maintenance';
  notes?: string | null;
  checked_out_by: string;
  checked_out_by_name: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  booking_id: string;
  booking_code?: string;
  branch_id: string;
  customer_uid?: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  idempotency_key?: string;
  reference_no?: string | null;
  transaction_id?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  is_verified: boolean;
  notes?: string | null;
  recorded_by?: string;
  paid_at: string;
}

export interface RefundRecord {
  id: string;
  payment_id: string;
  booking_id: string;
  branch_id: string;
  amount: number;
  reason: string;
  razorpay_refund_id?: string | null;
  status: 'pending' | 'processed' | 'failed';
  created_at: string;
}

export interface ExpenseRecord {
  id: string;
  branch_id: string;
  category:
    | 'Salaries'
    | 'Electricity'
    | 'Rent'
    | 'Maintenance'
    | 'Cleaning'
    | 'Internet'
    | 'Laundry'
    | 'Repairs'
    | 'Marketing'
    | 'Other';
  description: string;
  amount: number;
  expense_date: string;
  payment_method: PaymentMethod;
  recorded_by?: string;
  recorded_by_name?: string;
  created_at: string;
}

export interface DailyReport {
  id: string;
  branch_id: string;
  branch_name: string;
  report_date: string;
  total_bookings: number;
  total_checkins: number;
  total_checkouts: number;
  cash_total: number;
  upi_total: number;
  oyo_total: number;
  other_total: number;
  total_collected: number;
  total_expenses: number;
  net_profit: number;
  notes?: string | null;
  generated_by: string;
  generated_by_name: string;
  created_at: string;
}

export interface UserProfileRecord {
  uid: string;
  email: string;
  full_name: string;
  role: UserRole;
  branch_id: string;
  staff_code?: string | null;
  mobile?: string | null;
  address?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface StaffInviteRecord {
  id: string;
  email: string;
  full_name: string;
  staff_code: string;
  role: 'manager' | 'staff';
  branch_id: string;
  mobile?: string | null;
  is_active: boolean;
  created_by: string;
  created_at: string;
}

export interface StaffAccount {
  id: string;
  user_id: string;
  staff_code: string;
  username: string;
  full_name: string;
  email: string;
  role?: 'manager' | 'staff';
  mobile?: string | null;
  branch_id: string;
  is_active: boolean;
  created_at: string;
}

export interface WebsiteImage {
  id: string;
  branch_id?: string | null;
  bucket: string;
  storage_path: string;
  public_url: string;
  category: 'hero' | 'room' | 'pg' | 'gallery' | 'banner' | 'reception' | 'exterior';
  title: string;
  sort_order: number;
  is_active: boolean;
}

export interface GuestReview {
  id: string;
  branch_id: string;
  customer_name: string;
  rating: number;
  comment: string;
  stay_type: string;
  is_approved: boolean;
  created_by?: string;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  user_id?: string | null;
  actor_role: string;
  action: string;
  record_type: string;
  record_id?: string | null;
  branch_id?: string | null;
  before_data?: Record<string, unknown> | null;
  after_data?: Record<string, unknown> | null;
  created_at: string;
}

export interface SiteSettings {
  brandName: string;
  tagline: string;
  subtext: string;
  supportEmail: string;
  dhankawadiPhone: string;
  nahrePhone: string;
  checkInTime: string;
  checkOutTime: string;
}

export interface SystemStatus {
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  firestoreConnected: boolean;
  seedInitialized: boolean;
  mode: 'firebase_live';
}

export interface AuthSessionUser {
  id: string;
  role: UserRole;
  full_name: string;
  email: string;
  mobile?: string | null;
  address?: string | null;
  staff_code?: string | null;
  username?: string | null;
  branch_id?: string | null;
}
