# Blossom Inn Lodge — Full-Stack Hotel & PG Management System

Production-ready multi-branch hotel, lodge, and PG booking & operations platform built with React, TypeScript, Tailwind CSS, Express.js, Supabase (PostgreSQL, Auth, Storage, Realtime), and Razorpay Test Mode.

## Architecture & Project Structure

- `src/` — React + TypeScript + Vite SPA
  - `components/` — Navbar (3-zone header + animated Three-Dot menu), RoomPhoto, PWAInstallButton, Footer
  - `pages/` — Public Website (`PublicPages.tsx`), Booking/Payment/Confirmation (`BookingFlowPages.tsx`), Customer Portal (`CustomerPortalPages.tsx`), Staff Portal (`StaffPortalPages.tsx`), Super Admin Dashboard (`AdminPortalPages.tsx`)
  - `utils/bookingRules.ts` — Pure domain rules (12 PM–11 AM full-day windows, 3-hour windows, overlap checks, Aadhaar masking, financial P&L) + `bookingRules.test.ts`
- `server/` & `server.ts` — Node.js + Express REST API, Zod validation, scrypt password hashing, HMAC session tokens, Razorpay server-side order creation & signature verification
- `supabase/` — Executable PostgreSQL migrations (`001_initial_schema.sql`, `002_rls_and_storage.sql`) and seed data (`seed.sql`)

## 1. Supabase Setup & SQL Migrations

Your app connects directly to Supabase project `xojpdnpatvvcazvbgpzu` (`https://xojpdnpatvvcazvbgpzu.supabase.co`).

Execute the SQL scripts in **Supabase Dashboard → SQL Editor** in this exact order:
1. `supabase/migrations/001_initial_schema.sql` (20 normalized tables, `btree_gist` exclusion constraints preventing double bookings, `create_booking_atomic` RPC, audit triggers)
2. `supabase/migrations/002_rls_and_storage.sql` (Strict RLS for Admin / Staff / Customer / Public + 5 Storage buckets)
3. `supabase/seed.sql` (Dhankawadi 16 rooms, Nahre 22 rooms + 5 PG rooms × 5 beds, default pricing, reviews, settings)

## 2. Environment Variables

Copy `.env.example` to `.env` and supply server-only secrets:
- `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` (already configured)
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only — never expose in `VITE_*`)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (Razorpay Test Mode)

## 3. Google OAuth & Admin / Staff Account Setup

- **Google OAuth**: In Supabase Dashboard → Authentication → Providers → Google, enable Google OAuth and add your deployed URL + `http://localhost:3000` to Redirect URLs.
- **Super Admin Setup**: Open the Three-Dot Menu → **Admin Login**. On first run (when `ADMIN_BOOTSTRAP_PASSCODE` is unset), the inline Admin Setup form lets you claim the Super Admin credentials securely; it locks immediately afterward.
- **Staff Accounts**: Sign in as Admin → **Staff** tab → create Staff ID (`BLI-STF-001`), username, email, password, and assigned branch. Staff can add new customers/bookings for their branch only; submitted records are strictly read-only.

## 4. Development & Verification Commands

```bash
npm install
npx tsx --test src/utils/bookingRules.test.ts
npm run lint
npm run build
npm run dev
```
