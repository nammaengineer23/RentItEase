# D1 database-operation compatibility inventory

Date: 2026-12-03
Branch: `migration/cloudflare-workers-d1-prototype`
Scope: targeted source inspection of 31 backend service/worker files, an additional 15 service/storage/integration files, and 15 controller/guard files. This remains a focused inventory, not an exhaustive scan of all 247 TypeScript files under `backend/src/`.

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

Three raw-query sites were found in the inspected files:

- `backend/src/modules/auth/auth.service.ts`: refresh-token rotation uses `SELECT ... FOR UPDATE` on `User` to serialize concurrent refreshes. SQLite/D1 does not support PostgreSQL row-level `FOR UPDATE` semantics.
- `backend/src/modules/push-notifications/notification-outbox.worker.ts`: outbox claiming uses a CTE, `FOR UPDATE SKIP LOCKED`, `NOW()`, `INTERVAL`, `UPDATE ... FROM`, and `RETURNING`. This is PostgreSQL-specific SQL and cannot be copied to D1 unchanged.
- `backend/src/modules/admin-billing/admin-plan-config.controller.ts`: plan list/create/update use `$queryRawUnsafe` with PostgreSQL `$1` placeholders, enum casts (`::"MembershipPlanCode"`), `numeric`/`jsonb` casts, `NOW()`, and `RETURNING`. Values are passed as parameters, but the SQL dialect and casts still require a SQLite/D1-specific implementation. The update path performs a separate SELECT then UPDATE, so concurrent edits can overwrite one another; preserve intended patch semantics with a single atomic update or explicit version check.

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
## Supplemental source scan: additional services and controllers

A second targeted pass inspected another 15 backend service/integration files and 15 controller/guard files. It did not complete the full 247-file repository scan.

### Additional database compatibility findings

- `backend/src/modules/admin-billing/admin-plan-config.controller.ts` contains the third raw-SQL location described above. This expands the raw SQL inventory beyond the two service/worker locations in the first pass.
- `backend/src/modules/admin/admin-audit.service.ts` exposes `Prisma.TransactionClient` in its `recordTx` method. This is an implementation-level Prisma type leaking into a reusable service boundary. Replace it with a repository/unit-of-work abstraction or a narrowly scoped callback contract during portability work.
- `backend/src/modules/reviews/reviews.service.ts` uses `$transaction` for page/count/aggregate reads and `groupBy`. These read-consistency operations may be separable if the API tolerates slight snapshot drift, but the choice must be explicit and tested.
- `backend/src/modules/app-feedback/app-feedback.service.ts` uses `aggregate`, `upsert`, and count operations. `social-media.service.ts` uses aggregate, upsert, updateMany, and lease-token guarded writes. Verify each operation against the exact D1 adapter and SQLite semantics, especially affected-row counts and concurrent conditional updates.
- Billing/admin controllers use `Prisma.Decimal` for membership-plan and membership amounts. The money representation issue applies beyond the payment service and must include plan pricing, membership amounts, invoices, and API serialization.
- `backend/src/modules/lease/lease.service.ts` creates a lease and then separately marks the property unavailable; completion/termination/cancellation separately update the lease and property. These currently are not wrapped in a transaction. D1 migration must make the related state transition atomic or add explicit recovery/idempotency logic. `create()` also performs a read-before-create active-lease check; concurrent lease creation can race unless backed by a unique constraint or atomic conditional write.
- Admin membership/premium-listing controller methods perform read-before-write checks (for an existing active membership/listing) followed by independent writes. Concurrency tests and database-enforced uniqueness/conditional transitions are needed; do not assume a preceding SELECT protects the write.

### Worker/runtime compatibility findings (not database findings)

- `backend/src/modules/social-media/campaigns/campaign-scheduler.service.ts` uses process-local `setInterval` timers. Cloudflare Workers should use Cron Triggers, Queues, or Workflows rather than relying on a long-lived process.
- The social media video pipeline depends on Node filesystem/temp paths, `child_process`/FFmpeg/FFprobe, `createReadStream`, Firebase Admin Storage, and YouTube upload streaming. This is not a direct Workers port. Keep it as a separate migration workstream (e.g. external render/publish service or Cloudflare Containers where appropriate); do not block a basic API Worker proof-of-concept on silently replacing this pipeline.
- Firebase Admin Auth/App Check/FCM/Storage and Google APIs appear in backend integrations. Each SDK/API needs a Workers compatibility check or a fetch-based/service binding adapter; successful Nest/Hono bootstrap alone will not establish compatibility.
- Social media publishing includes outbound network calls and retry timers. Move durable retries to queue/workflow primitives; do not depend on in-memory timers surviving Worker execution.

## Supplemental source scan: core modules and remaining high-impact services

A further pass inspected the application/database bootstrap and 15 core service files. This remains targeted; it is not a complete parse or execution of all 247 TypeScript files.

### Additional transaction and query findings

- `backend/src/modules/admin/admin.service.ts` contains several serializable `$transaction` workflows for privileged user/property moderation and approval operations, in addition to dashboard count snapshots. These are correctness-sensitive administrative state transitions, not merely ORM convenience calls. Preserve authorization checks and atomic transitions when porting.
- `backend/src/modules/booking/booking.service.ts` uses conditional `updateMany` writes for booking/property lifecycle transitions. D1 port must verify affected-row semantics and ensure each conditional write is part of an atomic workflow; a later read-back is not a substitute for atomicity.
- `backend/src/modules/membership/membership.service.ts` contains transactional membership/invoice workflows, repeated `Prisma.Decimal` usage, and a number of read-before-write checks for active memberships. D1 migration needs unique/conditional enforcement for concurrent activation and explicit payment idempotency.
- `backend/src/modules/payments/payments.service.ts` has webhook event deduplication implemented as a read followed by create, before downstream payment processing. Concurrent duplicate webhook delivery can race unless the unique event key and atomic insert/claim path enforce idempotency. Payment, booking and invoice changes are grouped in transactions and must remain atomic.
- `backend/src/modules/notifications/notifications.service.ts` groups notification creation in a transaction and uses JSON input values. D1 adapter JSON write/read behavior and notification/outbox atomicity require integration tests.
- `backend/src/modules/properties/properties.service.ts` uses `groupBy`, paginated read/count transactions, and multi-write transactions for property amenities. Keep search/filter behavior equivalent and validate SQLite query plans/indexes for production-scale filters.
- `backend/src/modules/property-images/property-images.service.ts` uses transactions for image ordering/primary-image changes and invokes `child_process`, temporary filesystem writes, and FFprobe for video validation. The media validation path is not Workers-compatible as currently implemented; isolate it behind a media-validation service or move it to a compatible external runtime.
- `backend/src/modules/push-notifications/push-notifications.service.ts` accepts `Prisma.TransactionClient | PrismaService` as a dependency parameter, another Prisma transaction-client leak across service boundaries. Replace with a provider-neutral persistence contract or move the atomic notification/outbox write into a repository method.
- `backend/src/modules/chat/chat.service.ts` uses a transaction for messages plus count pagination; this is likely a read-snapshot choice, but should be deliberately preserved or relaxed rather than assumed portable.
- `backend/src/modules/admin/admin.service.ts` and `reviews.service.ts` use transaction array/callback patterns and Serializable isolation. Verify the exact D1 adapter's supported behavior; SQLite's single-writer concurrency model is not equivalent to PostgreSQL Serializable.

### Bootstrap, process and integration findings

- `backend/src/app.module.ts` configures static uploads using `process.cwd()` and `ServeStaticModule`; a Worker API should not assume a writable local filesystem or serve the Flutter static site from this Nest module. Keep the Flutter Worker/site deployment separate and move uploads to R2/service bindings.
- `backend/src/database/prisma.service.ts` registers a `process.on('beforeExit')` handler. This process lifecycle hook is not a valid Worker lifecycle strategy; the Worker entrypoint must create/reuse request-safe database client resources without relying on process exit hooks.
- Firebase Admin Storage is used by `social-media.storage.service.ts`, including Node filesystem reads/writes and timer-based retries. Firebase Admin SDK compatibility and service-account handling require separate verification; use Worker-compatible fetch/service-binding integration where appropriate rather than assuming Node SDK support.
- `payments.service.ts` uses `setTimeout` for retry/backoff around external payment operations. Worker execution should use bounded request logic and durable queue/workflow retries for work that must survive execution termination.
- The existing app imports both `database/prisma.service.ts` and `prisma/prisma.service.ts` across modules. Consolidate the duplicate Prisma providers behind one explicit database adapter boundary before attempting runtime portability; do not allow separate generated clients/connections per module.

### Additional D1 migration test requirements

- Concurrent duplicate Razorpay webhook deliveries for the same event ID.
- Concurrent membership activation for the same user/plan and concurrent lease creation for the same property.
- Admin approval/moderation races and property amenity/image reorder races.
- Notification + outbox creation failure injection to prove no orphaned or missing event.
- Conditional `updateMany` affected-row checks for booking, social post lease tokens, and outbox delivery leases.
- Query equivalence tests for property search, grouping, dashboard counts, reviews aggregates, and admin search, including case-insensitive matching and enum filters.
