-- =============================================================================
-- BLOSSOM INN LODGE - STRICT ROW LEVEL SECURITY (RLS) & STORAGE POLICIES
-- Execute immediately after 001_initial_schema.sql in Supabase SQL Editor
-- =============================================================================

-- Enable RLS on every sensitive and operational table
alter table public.branches enable row level security;
alter table public.profiles enable row level security;
alter table public.staff enable row level security;
alter table public.rooms enable row level security;
alter table public.pg_rooms enable row level security;
alter table public.pg_beds enable row level security;
alter table public.customers enable row level security;
alter table public.pricing enable row level security;
alter table public.price_history enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_beds enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.expenses enable row level security;
alter table public.website_images enable row level security;
alter table public.settings enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.room_status_history enable row level security;
alter table public.activity_logs enable row level security;

-- =============================================================================
-- PUBLIC READ POLICIES (Non-sensitive catalog & approved content only)
-- =============================================================================
drop policy if exists "Public can read active branches" on public.branches;
create policy "Public can read active branches" on public.branches
  for select using (is_active = true or public.is_admin());

drop policy if exists "Public can read active rooms" on public.rooms;
create policy "Public can read active rooms" on public.rooms
  for select using (is_active = true or public.is_admin());

drop policy if exists "Public can read active pg_rooms" on public.pg_rooms;
create policy "Public can read active pg_rooms" on public.pg_rooms
  for select using (is_active = true or public.is_admin());

drop policy if exists "Public can read pg_beds" on public.pg_beds;
create policy "Public can read pg_beds" on public.pg_beds
  for select using (true);

drop policy if exists "Public can read pricing" on public.pricing;
create policy "Public can read pricing" on public.pricing
  for select using (true);

drop policy if exists "Public can read active website images" on public.website_images;
create policy "Public can read active website images" on public.website_images
  for select using (is_active = true or public.is_admin());

drop policy if exists "Public can read approved reviews" on public.reviews;
create policy "Public can read approved reviews" on public.reviews
  for select using (is_approved = true or public.is_admin());

drop policy if exists "Public can read public settings" on public.settings;
create policy "Public can read public settings" on public.settings
  for select using (key in ('site_info', 'hero_content', 'contact_info', 'amenities'));

-- =============================================================================
-- PROFILES (Customer reads/updates own non-role fields; Admin manages all)
-- =============================================================================
drop policy if exists "Users read own profile or admin" on public.profiles;
create policy "Users read own profile or admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- =============================================================================
-- STAFF TABLE (Admin full control; Staff reads own record only)
-- =============================================================================
drop policy if exists "Staff reads own record or admin" on public.staff;
create policy "Staff reads own record or admin" on public.staff
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Admin manages staff" on public.staff;
create policy "Admin manages staff" on public.staff
  for all using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- CUSTOMERS (Strict role separation: Staff INSERT + branch READ ONLY; NO UPDATE/DELETE)
-- =============================================================================
drop policy if exists "Admin full access customers" on public.customers;
create policy "Admin full access customers" on public.customers
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Customer reads own customer record" on public.customers;
create policy "Customer reads own customer record" on public.customers
  for select using (profile_id = auth.uid());

drop policy if exists "Customer creates own customer record" on public.customers;
create policy "Customer creates own customer record" on public.customers
  for insert with check (profile_id = auth.uid());

drop policy if exists "Staff reads assigned branch customers" on public.customers;
create policy "Staff reads assigned branch customers" on public.customers
  for select using (public.is_staff() and branch_id = public.current_staff_branch_id());

drop policy if exists "Staff inserts new branch customers" on public.customers;
create policy "Staff inserts new branch customers" on public.customers
  for insert with check (
    public.is_staff()
    and branch_id = public.current_staff_branch_id()
    and created_by = auth.uid()
  );
-- Notice: NO update or delete policy for Staff on public.customers -> enforced at DB layer!

-- =============================================================================
-- BOOKINGS & BOOKING_BEDS (Staff INSERT + branch READ ONLY; Customer own only)
-- =============================================================================
drop policy if exists "Admin full access bookings" on public.bookings;
create policy "Admin full access bookings" on public.bookings
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Customer reads own bookings" on public.bookings;
create policy "Customer reads own bookings" on public.bookings
  for select using (customer_profile_id = auth.uid());

drop policy if exists "Customer creates own booking" on public.bookings;
create policy "Customer creates own booking" on public.bookings
  for insert with check (
    customer_profile_id = auth.uid()
    and source = 'online'
  );

drop policy if exists "Customer cancels own upcoming booking" on public.bookings;
create policy "Customer cancels own upcoming booking" on public.bookings
  for update using (
    customer_profile_id = auth.uid()
    and status in ('pending', 'reserved', 'confirmed')
    and check_in_status = 'not_checked_in'
  )
  with check (
    customer_profile_id = auth.uid()
    and status = 'cancelled'
  );

drop policy if exists "Staff reads assigned branch bookings" on public.bookings;
create policy "Staff reads assigned branch bookings" on public.bookings
  for select using (public.is_staff() and branch_id = public.current_staff_branch_id());

drop policy if exists "Staff inserts assigned branch bookings" on public.bookings;
create policy "Staff inserts assigned branch bookings" on public.bookings
  for insert with check (
    public.is_staff()
    and branch_id = public.current_staff_branch_id()
    and created_by = auth.uid()
  );
-- Notice: NO update or delete policy for Staff on public.bookings!

drop policy if exists "Admin full access booking_beds" on public.booking_beds;
create policy "Admin full access booking_beds" on public.booking_beds
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Staff reads branch booking_beds" on public.booking_beds;
create policy "Staff reads branch booking_beds" on public.booking_beds
  for select using (public.is_staff() and branch_id = public.current_staff_branch_id());

drop policy if exists "Customer reads own booking_beds" on public.booking_beds;
create policy "Customer reads own booking_beds" on public.booking_beds
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_beds.booking_id and b.customer_profile_id = auth.uid()
    )
  );

-- =============================================================================
-- PAYMENTS & REFUNDS (Staff INSERT + READ only; Admin full; Customer own READ)
-- =============================================================================
drop policy if exists "Admin full access payments" on public.payments;
create policy "Admin full access payments" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Customer reads own payments" on public.payments;
create policy "Customer reads own payments" on public.payments
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = payments.booking_id and b.customer_profile_id = auth.uid()
    )
  );

drop policy if exists "Staff reads branch payments" on public.payments;
create policy "Staff reads branch payments" on public.payments
  for select using (public.is_staff() and branch_id = public.current_staff_branch_id());

drop policy if exists "Staff inserts initial branch payment" on public.payments;
create policy "Staff inserts initial branch payment" on public.payments
  for insert with check (
    public.is_staff()
    and branch_id = public.current_staff_branch_id()
    and recorded_by = auth.uid()
  );
-- Notice: NO update or delete policy for Staff on public.payments!

drop policy if exists "Admin full access refunds" on public.refunds;
create policy "Admin full access refunds" on public.refunds
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Customer reads own refunds" on public.refunds;
create policy "Customer reads own refunds" on public.refunds
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = refunds.booking_id and b.customer_profile_id = auth.uid()
    )
  );

-- =============================================================================
-- ADMIN-ONLY MANAGEMENT TABLES (Branches, Rooms, Pricing, Expenses, Logs, Settings)
-- =============================================================================
drop policy if exists "Admin manages branches" on public.branches;
create policy "Admin manages branches" on public.branches
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages rooms" on public.rooms;
create policy "Admin manages rooms" on public.rooms
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages pg_rooms" on public.pg_rooms;
create policy "Admin manages pg_rooms" on public.pg_rooms
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages pg_beds" on public.pg_beds;
create policy "Admin manages pg_beds" on public.pg_beds
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages pricing" on public.pricing;
create policy "Admin manages pricing" on public.pricing
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin reads price_history" on public.price_history;
create policy "Admin reads price_history" on public.price_history
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages expenses" on public.expenses;
create policy "Admin manages expenses" on public.expenses
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages website_images" on public.website_images;
create policy "Admin manages website_images" on public.website_images
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages settings" on public.settings;
create policy "Admin manages settings" on public.settings
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manages reviews" on public.reviews;
create policy "Admin manages reviews" on public.reviews
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Customer inserts own review" on public.reviews;
create policy "Customer inserts own review" on public.reviews
  for insert with check (customer_profile_id = auth.uid());

drop policy if exists "Admin and staff read room_status_history" on public.room_status_history;
create policy "Admin and staff read room_status_history" on public.room_status_history
  for select using (public.is_admin() or (public.is_staff() and branch_id = public.current_staff_branch_id()));

drop policy if exists "Admin writes room_status_history" on public.room_status_history;
create policy "Admin writes room_status_history" on public.room_status_history
  for insert with check (public.is_admin());

drop policy if exists "Users read own notifications or admin" on public.notifications;
create policy "Users read own notifications or admin" on public.notifications
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Admin manages notifications" on public.notifications;
create policy "Admin manages notifications" on public.notifications
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin reads activity_logs" on public.activity_logs;
create policy "Admin reads activity_logs" on public.activity_logs
  for select using (public.is_admin());

drop policy if exists "Authenticated inserts activity_logs" on public.activity_logs;
create policy "Authenticated inserts activity_logs" on public.activity_logs
  for insert with check (auth.uid() is not null);

-- =============================================================================
-- SUPABASE STORAGE BUCKETS & POLICIES
-- =============================================================================
insert into storage.buckets (id, name, public)
values
  ('lodge-images', 'lodge-images', true),
  ('room-images', 'room-images', true),
  ('pg-images', 'pg-images', true),
  ('gallery-images', 'gallery-images', true),
  ('booking-documents', 'booking-documents', false)
on conflict (id) do nothing;

-- Public read for website media buckets
drop policy if exists "Public view lodge media" on storage.objects;
create policy "Public view lodge media" on storage.objects
  for select using (bucket_id in ('lodge-images', 'room-images', 'pg-images', 'gallery-images'));

-- Admin full upload/replace/delete across all buckets
drop policy if exists "Admin manage all storage objects" on storage.objects;
create policy "Admin manage all storage objects" on storage.objects
  for all using (public.is_admin()) with check (public.is_admin());

-- Customers view their own folder inside booking-documents
drop policy if exists "Customer reads own booking documents" on storage.objects;
create policy "Customer reads own booking documents" on storage.objects
  for select using (
    bucket_id = 'booking-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
