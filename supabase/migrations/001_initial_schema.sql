-- =============================================================================
-- BLOSSOM INN LODGE - SUPABASE POSTGRESQL INITIAL SCHEMA MIGRATION
-- Target Project: xojpdnpatvvcazvbgpzu
-- Execute in Supabase Dashboard -> SQL Editor
-- =============================================================================

-- Required extensions for UUID generation and GiST range exclusion constraints
create extension if not exists "pgcrypto";
create extension if not exists "btree_gist";

-- =============================================================================
-- ENUMS
-- =============================================================================
do $$ begin
  create type public.user_role as enum ('admin', 'staff', 'customer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.room_status as enum ('available', 'occupied', 'reserved', 'cleaning', 'maintenance');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.booking_type as enum ('three_hour', 'full_day', 'pg');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.booking_status as enum ('pending', 'reserved', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum ('upi', 'cash', 'online', 'oyo', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('pending', 'partially_paid', 'paid', 'failed', 'refunded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.pricing_category as enum (
    'standard_full_day',
    'standard_three_hour',
    'extra_bed',
    'pg_room',
    'pg_bed',
    'pg_extra_bed'
  );
exception when duplicate_object then null; end $$;

-- =============================================================================
-- 1. BRANCHES
-- =============================================================================
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug in ('dhankawadi', 'nahre')),
  name text not null,
  tagline text not null default 'Comfort. Privacy. Hospitality.',
  address text not null,
  city text not null default 'Pune',
  pincode text not null,
  phone text not null,
  whatsapp text not null,
  email text not null,
  maps_url text not null,
  maps_embed_url text,
  total_standard_rooms integer not null check (total_standard_rooms > 0),
  has_pg boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 2. PROFILES (Linked 1:1 with auth.users)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'customer',
  full_name text not null,
  mobile text,
  email text not null,
  address text,
  assigned_branch_id uuid references public.branches(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_mobile on public.profiles(mobile);

-- =============================================================================
-- 3. STAFF
-- =============================================================================
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  staff_code text not null unique, -- e.g. BLI-STF-001
  username text not null unique,
  full_name text not null,
  email text not null unique,
  mobile text,
  branch_id uuid not null references public.branches(id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_staff_branch on public.staff(branch_id);
create index if not exists idx_staff_lookup on public.staff(lower(staff_code), lower(username));

-- =============================================================================
-- 4. ROOMS (Standard Rooms: 16 Dhankawadi, 22 Nahre)
-- =============================================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  room_number text not null,
  floor integer not null default 1,
  room_type text not null default 'Deluxe AC',
  is_ac boolean not null default true,
  max_guests integer not null default 2 check (max_guests > 0),
  status public.room_status not null default 'available',
  amenities text[] not null default array['AC', 'Wi-Fi', 'TV', 'Hot Water', 'Room Service'],
  description text,
  image_url text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(branch_id, room_number)
);

create index if not exists idx_rooms_branch_status on public.rooms(branch_id, status);

-- =============================================================================
-- 5. PG ROOMS (5 PG Rooms in Nahre)
-- =============================================================================
create table if not exists public.pg_rooms (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  room_number text not null,
  floor integer not null default 3,
  standard_beds_count integer not null default 3 check (standard_beds_count > 0),
  max_extra_beds integer not null default 2 check (max_extra_beds >= 0),
  extra_beds_enabled boolean not null default true,
  status public.room_status not null default 'available',
  amenities text[] not null default array['Wi-Fi', 'Wardrobe', 'Study Desk', 'RO Water', 'Daily Housekeeping'],
  image_url text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(branch_id, room_number)
);

-- =============================================================================
-- 6. PG BEDS (3 Standard Beds + 2 Extra Beds per PG Room)
-- =============================================================================
create table if not exists public.pg_beds (
  id uuid primary key default gen_random_uuid(),
  pg_room_id uuid not null references public.pg_rooms(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  bed_code text not null, -- e.g. 'Bed A', 'Bed B', 'Bed C', 'Extra 1', 'Extra 2'
  is_extra_bed boolean not null default false,
  is_permitted boolean not null default true,
  status public.room_status not null default 'available',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pg_room_id, bed_code)
);

create index if not exists idx_pg_beds_room on public.pg_beds(pg_room_id, status);

-- =============================================================================
-- 7. CUSTOMERS
-- =============================================================================
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  branch_id uuid not null references public.branches(id) on delete restrict,
  full_name text not null,
  short_name text not null,
  mobile text not null,
  email text,
  address text,
  -- Minimized Aadhaar storage: encrypted cipher + masked last 4 digits only
  aadhaar_last4 text check (aadhaar_last4 is null or char_length(aadhaar_last4) = 4),
  aadhaar_encrypted text,
  created_by uuid references public.profiles(id) on delete set null,
  created_by_staff_id uuid references public.staff(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_branch on public.customers(branch_id);
create index if not exists idx_customers_mobile on public.customers(mobile);
create index if not exists idx_customers_profile on public.customers(profile_id);

-- =============================================================================
-- 8. PRICING & 9. PRICE HISTORY
-- =============================================================================
create table if not exists public.pricing (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  category public.pricing_category not null,
  label text not null,
  amount numeric(12,2) not null check (amount >= 0),
  is_enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(branch_id, category)
);

create table if not exists public.price_history (
  id uuid primary key default gen_random_uuid(),
  pricing_id uuid not null references public.pricing(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  category public.pricing_category not null,
  old_price numeric(12,2) not null,
  new_price numeric(12,2) not null,
  reason text not null default 'Admin rate update',
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 10. BOOKINGS (With PostgreSQL GiST Exclusion Constraint against overlaps)
-- =============================================================================
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_code text not null unique,
  branch_id uuid not null references public.branches(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  customer_profile_id uuid references public.profiles(id) on delete set null,
  booking_type public.booking_type not null,
  room_id uuid references public.rooms(id) on delete restrict,
  pg_room_id uuid references public.pg_rooms(id) on delete restrict,
  check_in_at timestamptz not null,
  check_out_at timestamptz not null,
  stay_period tstzrange generated always as (tstzrange(check_in_at, check_out_at, '[)')) stored,
  guests_count integer not null default 1 check (guests_count > 0),
  rooms_count integer not null default 1 check (rooms_count > 0),
  extra_beds_count integer not null default 0 check (extra_beds_count >= 0),
  -- Preserved snapshot of prices at booking confirmation time
  unit_price numeric(12,2) not null check (unit_price >= 0),
  extra_bed_unit_price numeric(12,2) not null default 0 check (extra_bed_unit_price >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0 and paid_amount <= total_amount),
  remaining_amount numeric(12,2) generated always as (total_amount - paid_amount) stored,
  payment_method public.payment_method not null default 'online',
  payment_status public.payment_status not null default 'pending',
  status public.booking_status not null default 'confirmed',
  check_in_status text not null default 'not_checked_in' check (check_in_status in ('not_checked_in', 'checked_in')),
  check_out_status text not null default 'not_checked_out' check (check_out_status in ('not_checked_out', 'checked_out')),
  special_requests text,
  staff_notes text,
  source text not null default 'online' check (source in ('online', 'staff_desk', 'admin')),
  staff_id uuid references public.staff(id) on delete set null,
  staff_name text,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (check_out_at > check_in_at)
);

-- CRITICAL BOOKING RULE: PostgreSQL exclusion constraint preventing overlapping active room bookings
alter table public.bookings
  drop constraint if exists bookings_no_room_overlap;
alter table public.bookings
  add constraint bookings_no_room_overlap
  exclude using gist (
    room_id with =,
    stay_period with &&
  )
  where (room_id is not null and status in ('reserved', 'confirmed', 'checked_in'));

create index if not exists idx_bookings_branch_dates on public.bookings(branch_id, check_in_at, check_out_at);
create index if not exists idx_bookings_customer on public.bookings(customer_id);
create index if not exists idx_bookings_profile on public.bookings(customer_profile_id);
create index if not exists idx_bookings_status on public.bookings(status);

-- =============================================================================
-- 11. BOOKING BEDS (Individual PG bed allocation + exclusion constraint)
-- =============================================================================
create table if not exists public.booking_beds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  pg_bed_id uuid not null references public.pg_beds(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  stay_period tstzrange not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(booking_id, pg_bed_id)
);

alter table public.booking_beds
  drop constraint if exists booking_beds_no_overlap;
alter table public.booking_beds
  add constraint booking_beds_no_overlap
  exclude using gist (
    pg_bed_id with =,
    stay_period with &&
  )
  where (is_active = true);

-- =============================================================================
-- 12. PAYMENTS & 13. REFUNDS
-- =============================================================================
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  transaction_id text,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  razorpay_signature text,
  is_verified boolean not null default false,
  notes text,
  recorded_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_booking on public.payments(booking_id);
create index if not exists idx_payments_branch_date on public.payments(branch_id, paid_at);

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null,
  razorpay_refund_id text unique,
  status text not null default 'processed' check (status in ('pending', 'processed', 'failed')),
  processed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 14. EXPENSES (Financial Management)
-- =============================================================================
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete restrict,
  category text not null check (category in ('Salaries', 'Electricity', 'Rent', 'Maintenance', 'Cleaning', 'Internet', 'Laundry', 'Repairs', 'Marketing', 'Other')),
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method public.payment_method not null default 'cash',
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_expenses_branch_date on public.expenses(branch_id, expense_date);

-- =============================================================================
-- 15. WEBSITE IMAGES, 16. SETTINGS, 17. REVIEWS, 18. NOTIFICATIONS,
-- 19. ROOM STATUS HISTORY, 20. ACTIVITY LOGS
-- =============================================================================
create table if not exists public.website_images (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  bucket text not null default 'gallery-images',
  storage_path text not null,
  public_url text not null,
  category text not null check (category in ('hero', 'room', 'pg', 'gallery', 'banner', 'reception', 'exterior')),
  title text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  customer_profile_id uuid references public.profiles(id) on delete set null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null,
  stay_type text default 'Full-Day Stay',
  is_approved boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info' check (type in ('info', 'booking', 'payment', 'reminder', 'alert')),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.room_status_history (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  old_status public.room_status not null,
  new_status public.room_status not null,
  notes text,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  action text not null,
  record_type text not null,
  record_id text,
  branch_id uuid references public.branches(id) on delete set null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_created on public.activity_logs(created_at desc);

-- =============================================================================
-- TRIGGERS & HELPER FUNCTIONS
-- =============================================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['branches','profiles','staff','rooms','pg_rooms','pg_beds','customers','pricing','bookings']
  loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', t, t);
    execute format('create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();', t, t);
  end loop;
end $$;

-- Auto-create profile row on auth.users sign-up (always defaults to customer role; prevents role escalation)
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name, mobile, email, address)
  values (
    new.id,
    'customer',
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'mobile',
    new.email,
    new.raw_user_meta_data->>'address'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Role helpers evaluated strictly in PostgreSQL (never trusting client claims)
create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists(
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and is_active = true
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists(
    select 1 from public.profiles p
    join public.staff s on s.user_id = p.id
    where p.id = auth.uid() and p.role = 'staff' and p.is_active = true and s.is_active = true
  );
$$;

create or replace function public.current_staff_branch_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select s.branch_id from public.staff s
  where s.user_id = auth.uid() and s.is_active = true
  limit 1;
$$;

-- Prevent users from changing their own role or active flag via profile update
create or replace function public.guard_profile_role_update()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    new.role := old.role;
    new.is_active := old.is_active;
    new.assigned_branch_id := old.assigned_branch_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_role on public.profiles;
create trigger trg_guard_profile_role
  before update on public.profiles
  for each row execute function public.guard_profile_role_update();

-- Atomic booking creation RPC (locks room/beds, preserves active pricing, logs activity)
create or replace function public.create_booking_atomic(
  p_branch_id uuid,
  p_customer_id uuid,
  p_customer_profile_id uuid,
  p_booking_type public.booking_type,
  p_room_id uuid,
  p_pg_room_id uuid,
  p_pg_bed_ids uuid[],
  p_check_in_at timestamptz,
  p_check_out_at timestamptz,
  p_guests_count integer,
  p_extra_beds_count integer,
  p_payment_method public.payment_method,
  p_advance_paid numeric,
  p_special_requests text,
  p_staff_notes text,
  p_source text,
  p_staff_id uuid,
  p_staff_name text,
  p_created_by uuid
)
returns public.bookings
language plpgsql
security definer set search_path = public
as $$
declare
  v_unit_price numeric(12,2) := 0;
  v_extra_unit numeric(12,2) := 0;
  v_nights integer := 1;
  v_total numeric(12,2) := 0;
  v_paid numeric(12,2) := coalesce(p_advance_paid, 0);
  v_pay_status public.payment_status := 'pending';
  v_code text;
  v_branch_slug text;
  v_booking public.bookings;
  v_bed_id uuid;
  v_period tstzrange;
begin
  if p_check_out_at <= p_check_in_at then
    raise exception 'Check-out time must be after check-in time';
  end if;

  select slug into v_branch_slug from public.branches where id = p_branch_id and is_active = true;
  if v_branch_slug is null then
    raise exception 'Branch not found or inactive';
  end if;

  v_period := tstzrange(p_check_in_at, p_check_out_at, '[)');

  if p_booking_type = 'three_hour' then
    select amount into v_unit_price from public.pricing where branch_id = p_branch_id and category = 'standard_three_hour' and is_enabled = true;
    select coalesce(amount, 0) into v_extra_unit from public.pricing where branch_id = p_branch_id and category = 'extra_bed';
    v_total := coalesce(v_unit_price, 0) + (coalesce(p_extra_beds_count, 0) * coalesce(v_extra_unit, 0));
  elsif p_booking_type = 'full_day' then
    select amount into v_unit_price from public.pricing where branch_id = p_branch_id and category = 'standard_full_day';
    select coalesce(amount, 0) into v_extra_unit from public.pricing where branch_id = p_branch_id and category = 'extra_bed';
    v_nights := greatest(1, ceil(extract(epoch from (p_check_out_at - p_check_in_at)) / 86400.0)::integer);
    v_total := (coalesce(v_unit_price, 0) * v_nights) + (coalesce(p_extra_beds_count, 0) * coalesce(v_extra_unit, 0) * v_nights);
  elsif p_booking_type = 'pg' then
    select amount into v_unit_price from public.pricing where branch_id = p_branch_id and category = 'pg_bed';
    select coalesce(amount, 0) into v_extra_unit from public.pricing where branch_id = p_branch_id and category = 'pg_extra_bed';
    v_total := (coalesce(v_unit_price, 0) * greatest(1, coalesce(array_length(p_pg_bed_ids, 1), 1))) + (coalesce(p_extra_beds_count, 0) * coalesce(v_extra_unit, 0));
  end if;

  if p_room_id is not null then
    perform 1 from public.rooms where id = p_room_id and branch_id = p_branch_id for update;
    if not found then
      raise exception 'Selected room does not belong to this branch';
    end if;
    if exists (
      select 1 from public.bookings
      where room_id = p_room_id
        and status in ('reserved', 'confirmed', 'checked_in')
        and stay_period && v_period
    ) then
      raise exception 'Room is already booked for the selected time window';
    end if;
  end if;

  if v_paid > v_total then
    raise exception 'Paid amount cannot exceed total booking amount';
  end if;

  if v_paid >= v_total and v_total > 0 then
    v_pay_status := 'paid';
  elsif v_paid > 0 then
    v_pay_status := 'partially_paid';
  else
    v_pay_status := 'pending';
  end if;

  v_code := 'BLI-' || upper(substring(v_branch_slug, 1, 3)) || '-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 4));

  insert into public.bookings (
    booking_code, branch_id, customer_id, customer_profile_id, booking_type,
    room_id, pg_room_id, check_in_at, check_out_at, guests_count, rooms_count,
    extra_beds_count, unit_price, extra_bed_unit_price, total_amount, paid_amount,
    payment_method, payment_status, status, special_requests, staff_notes,
    source, staff_id, staff_name, created_by
  ) values (
    v_code, p_branch_id, p_customer_id, p_customer_profile_id, p_booking_type,
    p_room_id, p_pg_room_id, p_check_in_at, p_check_out_at, greatest(1, p_guests_count), 1,
    greatest(0, p_extra_beds_count), v_unit_price, v_extra_unit, v_total, v_paid,
    p_payment_method, v_pay_status, 'confirmed', p_special_requests, p_staff_notes,
    coalesce(p_source, 'online'), p_staff_id, p_staff_name, p_created_by
  )
  returning * into v_booking;

  if p_pg_bed_ids is not null and array_length(p_pg_bed_ids, 1) > 0 then
    foreach v_bed_id in array p_pg_bed_ids loop
      perform 1 from public.pg_beds where id = v_bed_id and branch_id = p_branch_id for update;
      if exists (
        select 1 from public.booking_beds
        where pg_bed_id = v_bed_id and is_active = true and stay_period && v_period
      ) then
        raise exception 'Selected PG bed is already allocated for this period';
      end if;
      insert into public.booking_beds (booking_id, pg_bed_id, branch_id, stay_period, is_active)
      values (v_booking.id, v_bed_id, p_branch_id, v_period, true);
    end loop;
  end if;

  if v_paid > 0 then
    insert into public.payments (booking_id, branch_id, amount, method, status, is_verified, recorded_by)
    values (
      v_booking.id, p_branch_id, v_paid, p_payment_method,
      case when v_paid >= v_total then 'paid'::public.payment_status else 'partially_paid'::public.payment_status end,
      case when p_payment_method in ('cash', 'upi', 'oyo') then true else false end,
      p_created_by
    );
  end if;

  if p_room_id is not null and p_check_in_at <= now() + interval '30 minutes' then
    update public.rooms set status = 'reserved', updated_by = p_created_by where id = p_room_id and status = 'available';
  end if;

  insert into public.activity_logs (user_id, actor_role, action, record_type, record_id, branch_id, after_data)
  values (
    p_created_by,
    case when p_staff_id is not null then 'staff' else 'customer' end,
    'CREATE_BOOKING',
    'booking',
    v_booking.id::text,
    p_branch_id,
    jsonb_build_object('booking_code', v_booking.booking_code, 'total_amount', v_booking.total_amount)
  );

  return v_booking;
end;
$$;
