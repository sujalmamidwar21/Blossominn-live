# Blossom Inn Lodge — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Role Integrity**: No user may self-assign `admin`, `manager`, or `staff` when creating or updating `/users/{userId}` unless backed by an Admin-created active record in `/staff_invites/{inviteId}` matching their verified `request.auth.token.email`, or via the bootstrapped Admin identity (`mamidwarsir22@gmail.com` with `email_verified == true`) / `/admins/{uid}`.
2. **Branch Isolation**: Staff users belong to one specific `branch_id` (`branch-dhankawadi` or `branch-nahre`) and can only read/insert `customers`, `bookings`, `checkins`, `checkouts`, and `payments` scoped to their assigned `branch_id`.
3. **PII Isolation**: `customers`, `users`, `bookings`, `checkins`, `checkouts`, `payments`, `expenses`, and `daily_reports` MUST never allow unauthenticated reads or blanket `isSignedIn()` reads. Customers can only read/list their own `bookings` (`customer_uid == request.auth.uid`) and `payments` (`customer_uid == request.auth.uid`).
4. **Duplicate Room Booking & Payment Prevention**: Every standard room booking requires an atomic sibling `/room_locks/{lockId}` written in the same transaction (`existsAfter` / `getAfter` enforced), and every payment requires an atomic sibling `/payment_locks/{idempotencyKey}` document so duplicate bookings or duplicate payments fail deterministically.
5. **Immutable Audit & Financial Logs**: `payments`, `checkins`, `checkouts`, `price_history`, `room_locks`, `payment_locks`, and `customers` (for staff) cannot be arbitrarily altered or deleted by non-admins after submission.
6. **Temporal & Volumetric Guarding**: All `createdAt` / `updatedAt` timestamps equal `request.time`; every ID matches `^[a-zA-Z0-9_\\-]+$` (`<= 128`); every string and bounded array enforces explicit `.size()` bounds matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: `POST /users/{uid}` by normal user with `{ role: "admin", email: "attacker@gmail.com" }`.
2. **Shadow / Ghost Field Injection**: `POST /bookings/{id}` with valid booking fields plus extra `{ is_free_vip: true }`.
3. **Unverified Admin Email Spoof**: Request with `token.email == "mamidwarsir22@gmail.com"` and `token.email_verified == false`.
4. **PII Blanket Read**: Normal customer `get` or `list` on `/customers` or `/customers/{otherId}`.
5. **Cross-Branch Staff Write**: Dhankawadi staff creating a `/bookings/{id}` or `/checkins/{id}` with `branch_id: "branch-nahre"`.
6. **Staff Financial Tampering**: Staff trying to `update` or `delete` an existing `/payments/{paymentId}` or `/bookings/{bookingId}`.
7. **Orphaned Payment Without Lock**: Creating `/payments/{paymentId}` without an atomic `/payment_locks/{idempotency_key}` or referencing a non-existent `booking_id`.
8. **Orphaned Booking Without Room Lock**: Creating a standard room `/bookings/{bookingId}` without creating `/room_locks/{lock_id}` in the same transaction.
9. **Resource Exhaustion / ID Poisoning**: Creating `/reviews/{2KB_string}` or `/reviews/{id}` with a 5000-character `comment`.
10. **Client Timestamp Spoofing**: Creating `/expenses/{id}` with backdated `createdAt` instead of `request.time`.
11. **Customer Reading Another Guest's Booking**: Querying `/bookings` without `where('customer_uid', '==', auth.uid)` as a customer.
12. **Terminal State Bypass**: Customer trying to `update` a `checked_out` or `cancelled` booking back to `confirmed`.
