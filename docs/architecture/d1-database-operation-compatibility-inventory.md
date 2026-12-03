# D1 database-operation compatibility inventory

Date: 2026-12-03
Branch: `migration/cloudflare-workers-d1-prototype`
Scope: targeted source inspection of 31 backend service/worker files (16 high-impact services plus 15 additional service files). This is a focused inventory, not yet an exhaustive scan of all 247 TypeScript files under `backend/src/`.

## Findings

### 1. Prisma transaction dependency is material

The inspected files contain 29 `$transaction` call sites. They are spread across properties, payments, booking, chat, notifications, auth, admin, membership, property images, reviews, social media, and settings services.

Some transaction use is for read consistency (for example, fetching a page and its total count together). Other uses are correctness/security boundaries and cannot be replaced with independent sequential writes without redesign.

High-risk atomic workflows observed:
- Payment verification/webhook: payment status, booking status, property availability, and invoice upsert are committed together.
- Booking creation: booking insert and conditional property lifecycle/availability transition are in a serializable transaction.
- Refresh-token rotation: transaction currently locks the user row before reading and rotating refresh tokens.
- Property submission: terms acceptance, lifecycle transition, and admin push-outbox event are written in one transaction.
- Notification creation: in-app notification and push outbox event are committed atomically.
- Admin approval/moderation and membership/payment-related workflows also contain multi-write transactions.
- Property image and settings workflows use transactions for grouped changes.

Prisma's D1 adapter does not provide normal Prisma `$transaction` support/ACID guarantees. These workflows require explicit redesign and concurrency/idempotency tests before D1 can be considered safe. D1 `batch()` atomicity is a possible lower-level primitive for grouped prepared statements, but does not make arbitrary Prisma transaction callbacks portable.

### 2. PostgreSQL row-locking and outbox claim SQL are hard blockers

Two raw-query sites were found in the inspected files:

- `backend/src/modules/auth/auth.service.ts`: refresh-token rotation uses `SELECT ... FOR UPDATE` on `User` to serialize concurrent refreshes. SQLite/D1 does not support PostgreSQL row-level `FOR UPDATE` semantics.
- `backend/src/modules/push-notifications/notification-outbox.worker.ts`: outbox claiming uses a CTE, `FOR UPDATE SKIP LOCKED`, `NOW()`, `INTERVAL`, `UPDATE ... FROM`, and `RETURNING`. This is PostgreSQL-specific SQL and cannot be copied to D1 unchanged.

The notification outbox worker is currently a process-local poller. A Workers migration should use Cloudflare-native scheduling/queue primitives or another explicit dispatch design, with atomic D1 claim/lease semantics and idempotent delivery. Do not run the existing timer/poller in a Worker by assumption.

### 3. Other Prisma operations

Observed in the inspected source:
- `createMany` appears in property amenities, notification delivery fan-out, and amenities seeding/services. Confirm the selected Prisma D1 adapter/version supports the exact options used, especially `skipDuplicates`.
- `upsert` appears in payment, push device, invoice, membership, social media, and settings flows. Test unique-conflict semantics and concurrent requests under SQLite/D1.
- `groupBy`/aggregate usage appears in property/review/social analytics. Verify supported aggregate and grouping features with the selected D1 adapter.
- `Prisma.Decimal` construction/use appears in invoices and membership/billing services. Monetary persistence and calculations need a deliberate integer-minor-unit or exact-decimal representation, with conversion at the API boundary.
- The prior schema scan found 17 `@db.Decimal` annotations and six JSON fields. SQLite affinity, JSON filtering, enum representation, DateTime precision, and unique/index behavior still need model-by-model validation.

### 4. No broad PostgreSQL operator inventory established yet

The focused source snippets inspected did not establish broad use of `ILIKE`, PostgreSQL JSONB operators, or PostgreSQL array operators. This is not proof of absence. GitHub code-search responses were marked incomplete, and the current pass did not download/scan every source file. A complete repository-wide static scan is still required before declaring SQL compatibility.

## D1 design implications

1. Keep the current PostgreSQL Prisma schema, migration history, Cloud Run runtime, and database intact.
2. Build a separate SQLite/D1 Prisma schema and Wrangler SQL migrations.
3. Introduce provider-neutral repository/service interfaces for workflows where business logic must survive a database change. Do not expose Prisma transaction-client types through those interfaces.
4. Redesign the booking/payment/property-submit/notification/outbox/auth-refresh workflows around explicit D1-supported atomic operations and concurrency control. Use integer minor units for money unless a verified exact-decimal strategy is selected.
5. Move scheduled work to Cloudflare-native scheduled/queue execution rather than assuming long-lived process timers.
6. Add race tests: simultaneous booking attempts, duplicate payment webhooks, simultaneous refresh-token rotations, duplicate property submissions, and concurrent outbox claims/deliveries.

## Gate decision

Do not start a full Prisma 7 upgrade or port application services to D1 yet. First finish an exhaustive static inventory and a minimal D1 adapter proof-of-concept. The D1 proof-of-concept must explicitly demonstrate the selected approach for atomic multi-statement writes and concurrent claims. If required business invariants cannot be preserved on D1, retain PostgreSQL or evaluate a different Cloudflare runtime/database architecture rather than weakening correctness.

Existing PostgreSQL/Cloud Run remains untouched.