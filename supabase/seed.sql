-- =============================================================================
-- BLOSSOM INN LODGE - INITIAL PRODUCTION SEED DATA
-- Execute after 001_initial_schema.sql and 002_rls_and_storage.sql
-- =============================================================================

-- 1. Seed Branches
insert into public.branches (id, slug, name, tagline, address, city, pincode, phone, whatsapp, email, maps_url, total_standard_rooms, has_pg)
values
  (
    '11111111-1111-4111-8111-111111111101',
    'dhankawadi',
    'Blossom Inn Lodge — Dhankawadi',
    'Executive Comfort & Private Stays near K.K Market Signal',
    'Near Satayu Hospital, K.K Market Signal, Balaji Nagar, Dhankawadi, Pune - 411043',
    'Pune',
    '411043',
    '+91 86699 48999',
    '918669948999',
    'dhankawadi@blossominnlodge.in',
    'https://www.google.com/maps/search/?api=1&query=Blossom+Inn+Dhankawadi+Balaji+Nagar+Pune+411043',
    16,
    false
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    'nahre',
    'Blossom Inn Lodge & PG — Nahre',
    'Safe Lodging & Student / Corporate PG near Zeal College Chowk',
    'Near Jogeshwari Misal, Zeal College Chowk, Narhe, Pune - 411041',
    'Pune',
    '411041',
    '+91 86699 48994',
    '918669948994',
    'nahre@blossominnlodge.in',
    'https://www.google.com/maps/search/?api=1&query=Blossom+Inn+Zeal+College+Chowk+Narhe+Pune+411041',
    22,
    true
  )
on conflict (slug) do update set
  name = excluded.name,
  address = excluded.address,
  phone = excluded.phone,
  total_standard_rooms = excluded.total_standard_rooms,
  has_pg = excluded.has_pg;

-- 2. Seed Dhankawadi 16 Standard Rooms (101 - 116)
insert into public.rooms (branch_id, room_number, floor, room_type, is_ac, max_guests, status, description)
select
  '11111111-1111-4111-8111-111111111101',
  (100 + gs)::text,
  case when gs <= 8 then 1 else 2 end,
  case when gs % 4 = 0 then 'Executive Suite AC' else 'Deluxe AC Room' end,
  true,
  case when gs % 4 = 0 then 3 else 2 end,
  'available',
  'Spacious private room with crisp white linens, AC, smart TV, electric kettle, and attached modern bathroom.'
from generate_series(1, 16) as gs
on conflict (branch_id, room_number) do nothing;

-- 3. Seed Nahre 22 Standard Rooms (201 - 222)
insert into public.rooms (branch_id, room_number, floor, room_type, is_ac, max_guests, status, description)
select
  '22222222-2222-4222-8222-222222222202',
  (200 + gs)::text,
  case when gs <= 11 then 1 else 2 end,
  case when gs <= 14 then 'Comfort AC Room' else 'Standard Non-AC Room' end,
  gs <= 14,
  2,
  'available',
  'Clean, peaceful stay near Zeal College Chowk with high-speed Wi-Fi, attached bath, and 24x7 reception support.'
from generate_series(1, 22) as gs
on conflict (branch_id, room_number) do nothing;

-- 4. Seed Nahre 5 PG Rooms (PG-1 to PG-5)
insert into public.pg_rooms (id, branch_id, room_number, floor, standard_beds_count, max_extra_beds, extra_beds_enabled, status)
values
  ('33333333-3333-4333-8333-333333333001', '22222222-2222-4222-8222-222222222202', 'PG-1', 3, 3, 2, true, 'available'),
  ('33333333-3333-4333-8333-333333333002', '22222222-2222-4222-8222-222222222202', 'PG-2', 3, 3, 2, true, 'available'),
  ('33333333-3333-4333-8333-333333333003', '22222222-2222-4222-8222-222222222202', 'PG-3', 3, 3, 2, true, 'available'),
  ('33333333-3333-4333-8333-333333333004', '22222222-2222-4222-8222-222222222202', 'PG-4', 3, 3, 2, true, 'available'),
  ('33333333-3333-4333-8333-333333333005', '22222222-2222-4222-8222-222222222202', 'PG-5', 3, 3, 2, true, 'available')
on conflict (branch_id, room_number) do nothing;

-- 5. Seed 3 Standard Beds + 2 Extra Beds for each of the 5 PG Rooms (25 total beds)
insert into public.pg_beds (pg_room_id, branch_id, bed_code, is_extra_bed, is_permitted, status)
select
  r.id,
  r.branch_id,
  b.bed_code,
  b.is_extra,
  true,
  'available'
from public.pg_rooms r
cross join (
  values
    ('Bed A', false),
    ('Bed B', false),
    ('Bed C', false),
    ('Extra 1', true),
    ('Extra 2', true)
) as b(bed_code, is_extra)
on conflict (pg_room_id, bed_code) do nothing;

-- 6. Seed Default Pricing
insert into public.pricing (branch_id, category, label, amount, is_enabled)
values
  ('11111111-1111-4111-8111-111111111101', 'standard_full_day', 'Full-Day Stay (12:00 PM - 11:00 AM)', 1200.00, true),
  ('11111111-1111-4111-8111-111111111101', 'standard_three_hour', 'Three-Hour Short Stay', 650.00, true),
  ('11111111-1111-4111-8111-111111111101', 'extra_bed', 'Additional Extra Bed', 300.00, true),
  ('22222222-2222-4222-8222-222222222202', 'standard_full_day', 'Full-Day Stay (12:00 PM - 11:00 AM)', 800.00, true),
  ('22222222-2222-4222-8222-222222222202', 'standard_three_hour', 'Three-Hour Short Stay', 500.00, true),
  ('22222222-2222-4222-8222-222222222202', 'extra_bed', 'Additional Extra Bed', 250.00, true),
  ('22222222-2222-4222-8222-222222222202', 'pg_room', 'PG Full Room Monthly Package', 13500.00, true),
  ('22222222-2222-4222-8222-222222222202', 'pg_bed', 'PG Individual Standard Bed', 4500.00, true),
  ('22222222-2222-4222-8222-222222222202', 'pg_extra_bed', 'PG Extra Bed Allocation', 3500.00, true)
on conflict (branch_id, category) do nothing;

-- 7. Seed Site Settings
insert into public.settings (key, value)
values
  ('site_info', '{"brandName":"Blossom Inn Lodge","tagline":"Comfort, Privacy and Hospitality","subtext":"AC & Non-AC Rooms · Family & Couple Friendly · Corporate & PG Stay"}'::jsonb),
  ('contact_info', '{"supportEmail":"care@blossominnlodge.in","dhankawadiPhone":"+91 86699 48999","nahrePhone":"+91 86699 48994","checkInTime":"12:00 PM","checkOutTime":"11:00 AM"}'::jsonb)
on conflict (key) do nothing;

-- 8. Seed Verified Guest Reviews
insert into public.reviews (branch_id, customer_name, rating, comment, stay_type, is_approved)
values
  ('11111111-1111-4111-8111-111111111101', 'Rohan Kulkarni', 5, 'Spotless rooms near KK Market Signal. Smooth check-in and very polite reception staff.', 'Full-Day Stay', true),
  ('11111111-1111-4111-8111-111111111101', 'Sneha Deshmukh', 5, 'Safe, quiet, and well-maintained property for family stays in Dhankawadi.', 'Full-Day Stay', true),
  ('22222222-2222-4222-8222-222222222202', 'Aarav Patil', 5, 'Best PG accommodation near Zeal College Chowk with clean beds and reliable Wi-Fi.', 'PG Stay', true),
  ('22222222-2222-4222-8222-222222222202', 'Meera Joshi', 4, 'Great value at ₹800/night. Helpful staff and prompt room service.', 'Three-Hour Stay', true)
on conflict do nothing;
