# NestJS multi-write and transaction inventory for D1

**Status:** first-pass source inventory for architecture review. This is not a completed exhaustive audit of every Prisma write in every module, and it does not authorize a D1 repository implementation.

**Source reviewed:** service files on the migration branch, including Properties, Booking, Payments, Membership, Lease, Auth, Notifications, and Social Media. Prisma source: `backend/prisma/schema.prisma`.

## 1. Transaction inventory

| Service / operation | Current PostgreSQL behavior | D1 classification | Required D1 design |
|---|---|---|---|
| Properties list pagination | `$transaction([findMany,count])` | Read consistency only | Can use parallel reads if slight snapshot skew is accepted; otherwise use a single read strategy supported by D1. Not a write atomicity blocker. |
| Property update with amenity replacement | Interactive `$transaction`; property ownership/state checks and nested amenity delete/create | Atomic multi-row write | One D1 batch with guarded property update/ownership precondition plus amenity replacement, or explicit staged workflow with rollback. Never separate delete and insert. |
| Property amenity replacement helper | `deleteMany` followed by optional `createMany` | High-risk split write | Convert to one D1 batch; validate all amenity IDs before destructive work and ensure FK/unique failure rolls back replacement. |
| Booking creation from visit | Interactive `$transaction`; creates booking and conditionally transitions property lifecycle | Critical state transition | One guarded batch with conditional booking insert + property transition, enforce unique visit/activePropertyKey/paymentOrderCreationKey, and verify affected rows. Define conflict semantics and concurrency tests. |
| Booking approve/reject/payment-pending/cancel/complete | Several conditional `updateMany` calls; rejection/cancel/completion may also restore property availability | Multi-record state transitions | Each transition affecting Booking + Property must be atomic and guarded by expected current states. Do not split status update from property lifecycle update. Test competing requests and stale reads. |
| Payment webhook success | Interactive `$transaction`: rereads payment/booking/property; updates payment; updates booking; marks property unavailable; upserts invoice | Critical financial workflow | D1 batch with idempotent webhook event claim/deduplication and guarded payment transition; update booking/property and invoice in same atomic unit. Preserve unique provider IDs and invoice number. Reconcile provider success if DB outcome is ambiguous; never blindly replay external side effects. |
| Payment confirmation / invoice upsert | Interactive `$transaction`: payment update plus invoice upsert (and related state writes) | Critical financial workflow | Same guarded/idempotent design as webhook; define a single source of truth for payment success and ensure duplicate callbacks cannot create divergent states. |
| Membership creation / payment processing | Interactive `$transaction` creates membership; another transaction updates membership and upserts invoice | Critical financial workflow | Guard membership state, unique Razorpay IDs, and invoice identity in one batch. External payment confirmation remains outside D1 atomicity; use webhook/idempotency reconciliation. |
| Membership plan ensure | `upsert` | Single-statement logical upsert | Use SQLite `INSERT ... ON CONFLICT ...` with exact update semantics. Ensure concurrent bootstrap is safe. |
| Auth refresh rotation | Interactive `$transaction` with PostgreSQL row lock, then conditional refresh-token consumption / rotation | Critical concurrency primitive | D1 cannot reproduce PostgreSQL row locks. Replace with compare-and-swap / guarded batch on token hash and user/session state. Prove exactly-one-winner under concurrent rotations, password-change races, replay and ambiguous transport failure. |
| Auth password reset | Interactive `$transaction`: conditional token consumption, password update, refresh-token revocation | Critical security workflow | Follow the existing dedicated D1 reset contract: one guarded D1 batch; update user first, revoke refresh tokens second, consume reset token last; no blind retry after ambiguous transport failure. Confirm policy parity separately. |
| Auth change password | Interactive `$transaction`: password update + refresh-token revocation | Critical security workflow | One atomic guarded batch; define whether current session is also revoked and test concurrent refresh/change-password races. |
| Auth OTP challenge replacement | Separate `deleteMany` then `create` | Split-write race | Replace with a single D1 batch or an atomic upsert design. Define unique identity for target+purpose; preserve behavior for concurrent requests and mail/SMS failure. |
| Notifications create | Interactive `$transaction`: create in-app Notification and corresponding push outbox event | Critical outbox invariant | Insert notification + outbox event atomically. Preserve idempotencyKey uniqueness and ensure FCM delivery occurs only from persisted outbox state. |
| Notifications list | `$transaction([findMany,count,count])` | Read consistency only | Decide whether counts may be eventually/snapshot inconsistent; use efficient D1 read query strategy. |
| Social consent revoke | Consent upsert followed by conditional post cancellation update | Critical policy transition | Consent revocation and cancellation/claim invalidation must be one guarded batch. Prevent a publisher from continuing after consent is revoked. |
| Social post claim | Conditional `updateMany` with processing token/lease | Single guarded write | Suitable as compare-and-swap if claim token, lease expiry, attempt count and state predicates are atomic. |
| Social post publish completion | External platform publish, then conditional DB update by processingToken, then audit write | External side effect + persistence gap | Treat as distributed workflow. Persist attempt/claim before external publish; reconcile ambiguous provider result; persist externalId and PUBLISHED state before audit/cleanup. Audit failure must not erase confirmed publication. |
| Social post failure | Conditional state update by processingToken followed by audit write | Multi-write observability | Make state transition durable first; audit via outbox or same batch where safe. Preserve ambiguous-provider state as reconciliation-required and prevent automatic duplicate publishing. |
| Social post upsert / settings upsert | Single logical upserts | Single-statement logical upsert | Use explicit conflict targets and preserve idempotency/unique-key semantics. |

## 2. Important D1 incompatibilities

### PostgreSQL row locks
Auth refresh rotation currently uses PostgreSQL row locking. D1 does not provide an equivalent interactive transaction/row-lock model. A port must use guarded conditional SQL and prove one-winner semantics with parallel requests. A read-then-write check without a guarded write is not sufficient.

### D1 batch semantics
A D1 batch is the primary candidate for atomic groups of related SQL statements, but it is not a drop-in replacement for arbitrary Prisma transactions. For each batch:
- Encode the expected prior state in the SQL WHERE predicates.
- Use unique constraints as a final concurrency guard.
- Keep related writes in the same batch.
- Inspect every statement's `meta.changes` after the batch.
- Do not assume an affected-row mismatch discovered after commit can roll back the batch; design the SQL predicates so invalid transitions do not partially mutate state.
- Do not blindly retry after transport failure when the batch may have committed.

### External side effects
D1 cannot atomically commit with Razorpay, FCM, SMTP, Google APIs, Instagram, Facebook, or YouTube. Use persisted outbox/state-machine records, idempotency keys, leases, reconciliation, and safe retry rules. Never put external network calls inside a presumed database transaction.

## 3. Required additional source audit

This first pass did not fully inspect every service or every Prisma write expression. Before calling the inventory complete, inspect at least:
- Admin moderation, admin audit, and admin membership/billing controllers/services
- Property visits and enquiries
- Property images and uploads/storage
- Favorites, reviews, amenities, user settings/devices, feedback
- Push-notification and notification-outbox workers
- Invoices and premium listings
- Social publishing sub-services, campaign scheduler, analytics, account connections
- User deletion/deactivation and all cleanup paths
- Any Prisma calls in controllers, scheduled jobs, queues, scripts, and event handlers

Also search all backend source for `$transaction`, raw SQL, nested Prisma writes, `createMany`, `updateMany`, `deleteMany`, and read-modify-write patterns. The service table above is an initial high-risk inventory, not proof that all multi-write paths have been found.

## 4. Acceptance tests required before repository implementation

- Property edit/amenity replacement: injected FK/unique failure leaves original amenity set intact.
- Booking creation: parallel attempts for same visit/property yield one valid booking and consistent property lifecycle.
- Booking transitions: competing approve/reject/cancel/complete attempts cannot create mismatched booking/property states.
- Payment: duplicate/out-of-order webhook deliveries, unique payment IDs, invoice upsert, DB failure after provider success, and ambiguous batch response.
- Membership: duplicate payment callback, membership activation, invoice upsert and expiry race.
- Auth: concurrent refresh rotation, refresh vs password reset, refresh vs password change, token replay, OTP replacement race.
- Notifications: notification + outbox atomicity, duplicate idempotency key, concurrent worker claim, retry/lease expiry, FCM success followed by lost acknowledgement.
- Social: revoke consent vs active publisher, expired processing lease, provider success with lost response, persisted externalId before original R2 video deletion, audit write failure.
- Every FK cascade/SetNull and every unique/compound index in the schema acceptance suite.

## 5. Recommended sequence

1. Complete the remaining source audit in section 3.
2. Approve domain policies and storage contracts from `postgres-to-d1-domain-mapping.md`.
3. Implement a small D1 repository proof for one low-risk aggregate, then high-risk state transitions behind tests.
4. Do not create the full application schema or switch API traffic until transaction semantics and compatibility tests are reviewed.

## Safety boundary

No PostgreSQL schema/migration is changed. No remote D1 database is provisioned or modified. No production data, credentials, API routing, DNS, or deployment is touched.
