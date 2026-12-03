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

## Prisma schema and migration-history compatibility audit

Inspected the committed Prisma schema, migration lock, and selected historical migrations for membership-plan, social-media, notification-outbox, property-terms, and performance-index changes. This is a targeted migration-history review, not a full automated schema-vs-database drift comparison.

### Confirmed schema/provider blockers

- The current Prisma datasource is `postgresql`; `backend/prisma/migrations/migration_lock.toml` also pins `provider = "postgresql"`. Neither this schema nor its existing migration history can be reused as a D1/SQLite migration set. Create a separate SQLite Prisma schema and a new Wrangler/D1 SQL migration history; preserve PostgreSQL history as-is.
- `SocialCampaign.hashtags` is declared `String[]`, and its historical migration creates a PostgreSQL `TEXT[]` column. SQLite/D1 has no PostgreSQL array type. Confirm whether this legacy campaign model is still used; if retained, represent hashtags as validated JSON text or a normalized child table in the SQLite schema.
- The schema contains 17 PostgreSQL `@db.Decimal` annotations (from the earlier schema count). SQLite has no equivalent fixed-precision DECIMAL enforcement. Monetary values need an explicit exact representation—prefer integer minor units for INR with conversion at the API boundary, subject to Flutter/API compatibility tests. Coordinates also need an explicit precision/range strategy.
- PostgreSQL enum types are created in historical migrations. SQLite has no native enum type; preserve the same API/domain validation using text plus CHECK constraints or a controlled application-level mapping. Test all existing enum filters and serialized values.
- JSON fields are stored as PostgreSQL JSONB in migrations. D1/SQLite JSON support is different; define canonical JSON text storage and validate JSON1 availability/semantics for each query before using JSON operators or aggregate behavior.
- `SocialCampaign.propertyId` is an `Int` with no relation to `Property`, whose primary key is `String`; its migration likewise creates an integer without a foreign key. This is a legacy integrity gap. Do not silently cast it or create a relation during migration without confirming whether the table contains live/needed data.

### Confirmed schema/migration/application drift

- `20260916154500_expand_membership_plan_admin_fields` adds `trialDays`, `features`, and `displayOrder` to `MembershipPlan`; `20261003080000_sync_schema_hardening` later explicitly drops all three columns and says they are no longer part of the Prisma model. However, `backend/src/modules/admin-billing/admin-plan-config.controller.ts` still selects, inserts, updates, and returns those columns. The controller also accepts `trialDays`, `features`, and `displayOrder` in its DTO. On a database that has applied the later migration, those raw SQL operations will fail with missing-column errors. This is a pre-existing PostgreSQL/schema drift defect, not a D1-only issue. Resolve it against the intended admin plan-config contract before migration.
- The initial social migration creates `SocialAnalyticsSnapshot.campaignId` with no foreign key; the later `20260830040000_harden_social_marketing_workflow` migration renames it to `postId` and adds a foreign key to `SocialMediaPost`. The current Prisma schema correctly models `postId` and the relation. D1 migration generation must represent the final state, not replay PostgreSQL-specific intermediate steps.
- The original social campaign migration creates a standalone legacy `SocialCampaign` table with `TEXT[]` hashtags and integer property IDs. The current service code inspected uses `SocialMediaPost` and `SocialAnalyticsSnapshot` instead. Before deciding to omit this legacy table from the fresh D1 schema, complete a repository-wide reference/data-retention check and document whether it is intentionally retired.

### Index and constraint portability notes

- Existing schema relies heavily on compound unique/index definitions for idempotency and concurrency (e.g. `Booking.activePropertyKey`, `Booking.visitId`, `Payment.bookingId`, `RazorpayWebhookEvent.eventId`, `SocialMediaPost.idempotencyKey`, `NotificationOutbox.idempotencyKey`, and `(eventId, deviceId)`). Recreate the final unique constraints and indexes in D1 and add race tests; do not assume application-level prechecks are equivalent.
- PostgreSQL migrations use constructs such as `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ALTER COLUMN ... SET NOT NULL`, `DROP COLUMN IF EXISTS`, `DO $$ ... $$`, enum types/casts, JSONB casts, `TIMESTAMP(3)`, and `md5()`. These scripts are not directly executable as SQLite/D1 migrations. Translate the final schema and data transformations into reviewed SQLite-compatible migrations.
- PostgreSQL cascade/set-null foreign-key behavior is extensively relied upon. Ensure D1 foreign-key enforcement is enabled in the Worker/database configuration and test cascade behavior for users, properties, notifications/outbox deliveries, messages, and media metadata.

### Required follow-up before D1 schema authoring

- Resolve the MembershipPlan raw-SQL/schema mismatch and add a regression test for the admin plan-config endpoints.
- Decide whether legacy `SocialCampaign` is retained, migrated, or excluded after verifying code references and any required data.
- Produce a final-state SQLite schema from the domain model, not by mechanically rewriting the PostgreSQL migrations.
- Add migration tests that create a fresh D1 database from zero and verify all tables, foreign keys, unique indexes, JSON fields, enum checks, timestamps, and money representation.

## Legacy `SocialCampaign` reference check

Follow-up inspection of all 26 files under `backend/src/modules/social-media/` (services, controllers, DTOs, scheduler, processors, providers, analytics, and video helpers) found no references to the Prisma `SocialCampaign` model, `socialCampaign` delegate, `campaignId`, or `SocialCampaignStatus`. The active social workflow inspected uses `SocialMediaPost`, `SocialMarketingConsent`, `SocialAnalyticsSnapshot` (linked to a post), `SocialMediaAuditEvent`, and `SocialMediaSetting`.

The repository's current Prisma schema still declares `SocialCampaign` and `SocialCampaignStatus`, and the historical migration creates the table. The `SocialCampaign` migration has no foreign key to `Property`, and the `propertyId` column is integer while the current `Property.id` is string. No service usage was found in the inspected social-media module.

**Recommendation for a fresh D1 database:** treat `SocialCampaign` and `SocialCampaignStatus` as legacy candidates for exclusion, not as confirmed deletions yet. Before excluding them, perform a complete repository-wide reference scan (including scripts, seeds, tests, admin utilities, and deployment jobs) and confirm no external consumer depends on this table. If no consumers exist, omit the legacy model/table from the new D1 schema rather than reproducing its invalid property-key shape. Do not delete it from PostgreSQL or modify the existing PostgreSQL schema/migrations as part of this decision.

**Scope note:** this pass directly inspected the social-media source directory; it does not establish that no reference exists elsewhere in the 247-file backend source tree or in external tooling.
## MembershipPlan mismatch: endpoint-level confirmation

Follow-up inspection of all membership/admin-billing controllers, membership service, plan DTOs, and the final Prisma model confirms the mismatch is isolated to `backend/src/modules/admin-billing/admin-plan-config.controller.ts` among the inspected plan endpoints:

- `MembershipPlan` in the final Prisma schema contains `id`, `name`, `code`, `description`, `price`, `durationDays`, `isActive`, `createdAt`, and `updatedAt`; it has no `trialDays`, `features`, or `displayOrder`.
- The ordinary `admin-billing.controller.ts` and `membership.service.ts` use Prisma model operations against the final supported fields and do not rely on the three dropped columns.
- `admin-plan-config.controller.ts` remains a separate raw-SQL implementation that reads/writes the three removed fields and casts values using PostgreSQL-specific `::"MembershipPlanCode"`, `::numeric`, `::jsonb`, `$n` placeholders, and `NOW()`.
- The migration history explicitly drops those fields in `20261003080000_sync_schema_hardening/migration.sql`; this is not merely a difference between D1 and PostgreSQL.

**Recommended correction before D1 work:** reconcile `admin-plan-config.controller.ts` with the final product contract. If the extra fields are no longer required, remove the obsolete controller/route or refactor it to use Prisma and only the final schema fields; if the fields are still required, restore them deliberately in the canonical Prisma model and add a forward PostgreSQL migration before attempting any database portability work. Do not silently reintroduce them only in the D1 schema. Add endpoint tests for list/create/update and ensure the obsolete raw SQL path is no longer exercised.

**Migration impact:** the supported `MembershipPlan` domain model itself is straightforward to port; the raw-SQL admin-plan-config endpoint is a compatibility blocker until resolved. No source code or database was changed in this audit.
## Backend scripts and release-test portability audit

Inspected all six `backend/scripts/*.ts` utilities plus representative release E2E setup, helper, admin, and membership test files. These are operational/test tools rather than Worker request handlers; keep them outside the Worker runtime bundle and give them an explicit runtime/database target.

### Script-specific findings

- `scripts/audit-prisma-migrations.ts` is Node-only: it imports `node:child_process` and `node:fs`, invokes `npx prisma`, reads the PostgreSQL migration directory, and requires a disposable PostgreSQL shadow database for migration diff checks. It should remain a separate CI/maintenance command. Add a distinct D1 migration verification command using Wrangler/D1 local or remote test databases; do not adapt this script to run PostgreSQL migration SQL against D1.
- `scripts/seed-isolated-e2e-users.ts` explicitly requires a Neon PostgreSQL URL, an allowlisted `.neon.tech` host, database `neondb`, and the named E2E branch. A D1 test seed path needs its own explicit D1 binding/environment and disposable database guard; preserve the current PostgreSQL seed safeguards.
- `scripts/cleanup-e2e-data.ts` uses Prisma transaction callbacks and bulk `deleteMany` operations, with dry-run by default and a destructive confirmation token. It is schema-dependent and currently discovers only properties, bookings, payments, leases, membership plans/memberships and related notifications/invoices/premium listings. It must be reviewed and tested separately for the D1 test environment; never point it at production or a shared database.
- `scripts/reconcile-storage.ts` uses Firebase Admin, Google Cloud Storage listing/deletion, Prisma reads, Node environment variables, and a dry-run/explicit deletion gate. It is not compatible with a Worker runtime as written. The target R2 reconciliation utility should be a separate R2-aware maintenance job and must preserve the private-object authorization/retention rules; do not run the Firebase cleanup script against R2.
- `scripts/retention-admin-audit.ts` performs a direct `deleteMany` without a dry-run or explicit apply gate. It should not be scheduled as a Worker timer in its current form. Move retention into an explicit, bounded scheduled job with auditability, batch limits, and a dry-run/test path before enabling D1 cleanup.
- `scripts/social-provider-live-verification.ts` uses `googleapis` OAuth, direct provider `fetch`, Prisma and a concurrency test. It also writes analytics snapshots and resets/claims a live social post's status/lease fields. Treat it as a controlled operator-only integration test, not a Worker route or automatically scheduled job. Add an isolated test database/post requirement and explicit opt-in before any future execution against shared data.

### Test harness findings

- Release E2E tests are HTTP/API-level tests driven by `E2E_BASE_URL` and `/api/v1`; these can be reused against a Worker staging deployment after API compatibility is demonstrated, but they do not validate D1-specific SQL or schema behavior.
- The release helpers create unique run-scoped identifiers and use Razorpay webhook test secrets for payment scenarios. Keep secrets and test account setup isolated from production.
- Current E2E seed/setup utilities are PostgreSQL/Neon-specific. Add a separate D1-local migration/seed/test lane rather than weakening the existing PostgreSQL safeguards.
- The inspected membership E2E tests exercise public API behavior and do not reference the removed `MembershipPlan.trialDays`, `features`, or `displayOrder` fields. This supports treating those fields as obsolete in the current API contract, but it is not proof that no external admin client calls the legacy raw-SQL endpoint.

### D1 migration implications

- Separate Worker runtime code from Node operator scripts, migration tooling, media reconciliation, and provider integration tests. Do not import `node:fs`, `node:child_process`, `googleapis`, or Firebase Admin-only utilities into the Worker bundle.
- Build a dedicated D1 test harness that creates a fresh local D1 database, applies only the new Wrangler migrations, seeds isolated fixtures, runs DB-level correctness tests, and then runs the existing API E2E suite against the Worker adapter.
- Review the unguarded retention job and live social verification mutation behavior before any production or shared-environment scheduling. No scripts were executed and no database/storage resources were modified during this audit.
## Remaining runtime, upload, media, and review-service audit

Inspected additional service/controller files not covered in the earlier core workflow pass: amenities, app feedback, owner dashboard, reviews, invoices, user devices, health, generic uploads/storage, social scheduler/processor, video generation, Remotion integration, social media storage, and YouTube publishing.

### Additional database operation findings

- `ReviewsService` uses Prisma array-form `$transaction` for review listing/count/aggregate and aggregate/grouped-stat queries. Confirm D1 adapter support for array transactions and equivalent aggregate/groupBy semantics; add result-equivalence tests for empty datasets, nullable ratings, and pagination boundaries.
- The inspected amenities, app-feedback, owner-dashboard, invoices, user-device and health services showed no raw SQL or callback transaction usage in the searched code paths. This is a targeted source inspection, not proof that every query shape is D1-equivalent.
- `HealthService` reports `process.uptime()` and environment values. A Worker has no stable process uptime; return a platform-neutral health payload or omit uptime rather than reporting isolate lifetime as service uptime.

### Upload and storage portability blockers

- `UploadsController` uses Nest `FileInterceptor` from `@nestjs/platform-express` and Multer `memoryStorage()`, typed as `Express.Multer.File`. This is still Express/Multer-specific even though this route uses memory rather than disk. A Worker-native Hono/Nest adapter must parse multipart `FormData`/`Request` and pass a platform-neutral upload object (bytes, filename, MIME type, size) into the service layer.
- `uploads/multer.config.ts` defines `diskStorage()` at `./uploads/temp`; it is Node filesystem-specific. The inspected `UploadsModule` does not reference this configuration, but retain it as a legacy compatibility hazard until repository-wide references/build configuration confirm it is unused.
- `StorageService` delegates to `FirebaseService` and accepts `Express.Multer.File` across image/video/private/profile upload methods. Separate the storage domain interface from Express types before moving selected media workflows to R2. Keep profile-image storage unchanged unless explicitly approved; do not infer that profile images should move with property media.
- The currently inspected social media storage implementation still imports Firebase Admin Storage, Node filesystem/OS/DNS/network modules and buffers complete videos in memory. It stores `gcs://` references under `social-videos/`, uses Firebase signed URLs, and performs Firebase object listing/deletion. This does not implement the previously selected private Cloudflare R2 media architecture. Social-video storage migration is a separate R2 adapter task; preserve private access, short-lived signed URL behavior, and the rule that originals are deleted only after successful YouTube publication and persisted reference update.

### Social automation and video-generation blockers

- `CampaignSchedulerService` starts two process-local `setInterval` loops and invokes work during module initialization. These loops are not durable in Workers and can be duplicated or stopped across isolate lifetimes. Replace with Cloudflare Scheduled Workers/Queues (or another durable scheduler) and idempotent database-backed claims; do not retain per-isolate timers.
- `VideoGeneratorService` uses `node:child_process` FFmpeg, `node:fs/promises`, local `process.cwd()` temp directories, platform detection, local font paths, and `Buffer` file handling. It cannot execute in a standard Worker. The active `SocialMediaModule` registers `RemotionVideoService`, not this legacy `VideoGeneratorService`, but the latter remains in source and should be treated as a separately hosted Node renderer or retired only after a full reference check.
- `VideoService` is also Node-only: it writes downloaded source media to local disk and dynamically imports child_process/util to run FFmpeg/FFprobe. Do not bundle this path into a Worker. Use an external rendering service or a separately deployed container/worker process with durable object storage.
- `RemotionVideoService` avoids local filesystem/FFmpeg by calling an external HTTPS renderer, but uses Node-compatible timers/AbortController and signed media URLs. Its external renderer must itself be deployed independently; ensure it receives short-lived private R2 URLs and does not expose private object URLs in persisted/public responses.
- `YouTubeService` uses `googleapis` and `node:fs.createReadStream` for upload. Worker-native publishing needs a supported fetch/stream-based YouTube upload implementation or a dedicated Node publishing service. Do not assume the current Google client or filesystem stream works in Workers.
- `SocialMediaStorageService` uses Node DNS lookup and IP classification to defend against SSRF, then fetches the remote video, buffers up to 100 MB, and writes it to local temp storage or Firebase. Moving this to Workers requires a Worker-compatible SSRF/redirect policy and streaming/size limits; do not simply remove DNS/host validation. Prefer fetching only from known R2 object keys or strict allowlisted provider hosts.

### Recommended separation

1. Worker request path: Hono Fetch entrypoint, platform-neutral upload DTOs, authorization/business services, Prisma D1-compatible repository operations, R2 binding/client.
2. Durable background path: Cloudflare Queues + Scheduled Worker for outbox delivery and social scheduling/cleanup; use database-backed leases/idempotency rather than isolate timers.
3. Media rendering/publishing path: external Node container/service for FFmpeg/FFprobe and YouTube `createReadStream` workflows until a proven Worker-compatible replacement exists. Keep render/publish jobs idempotent and persist publication state before deleting originals.
4. Operator path: Node-only migration audit, cleanup, reconciliation and live-provider verification scripts remain separate from the Worker bundle.

No code, database, Firebase, R2, YouTube, or production resources were modified or invoked during this inspection. These are source-level compatibility findings only.

## Nest module registration and Worker request-path dependency graph (2026-12-03)

### Bootstrap boundary

The current `AppModule` imports the full application graph and is paired with `backend/src/main.ts`, which is not a Worker entrypoint. The bootstrap currently depends on:

- `NestFactory.create(AppModule)` and the default Express platform adapter.
- Express `json` / `urlencoded` middleware, Express request/response types, Express host/proxy properties, and `app.listen()`.
- Node `process.env`, `process.cwd()`, `path.join()`, `Buffer`, and process shutdown hooks.
- `helmet`, Express CORS, Nest ServeStatic and an on-disk `uploads` directory.
- OpenAPI setup through the Express `/api` middleware path.
- A global Prisma Decimal JSON serializer patch against the generated Prisma client.

The `AppModule` itself registers `ServeStaticModule` with `join(process.cwd(), 'uploads')`. This is incompatible with a Worker bundle/runtime and must not be imported into the Worker composition root. Preserve the existing Node bootstrap for PostgreSQL/Cloud Run while introducing a separate Worker composition root and Hono Fetch handler. Do not try to polyfill `process.cwd()` or emulate local static serving.

### Registered module graph and immediate consequences

All of the following are directly registered by `AppModule`: Auth, OTP, Users, Properties, Amenities, Uploads, PropertyImages, Favorites, PropertyVisits, Notifications, Reviews, Settings, OwnerDashboard, Chat, Lease, Payments, PushNotifications, Admin, Health, Mail, UserDevices, Membership, PremiumListings, Invoices, Booking, AdminBilling, SocialMedia, AppFeedback, Storage, Firebase, Database, and Prisma. The global throttler and App Check guards are also registered.

Important transitive edges found in module declarations:

- `PropertiesModule` imports Database, Auth, Storage and PushNotifications.
- `AuthModule` imports Firebase, Mail, OTP, Storage, Passport and JWT.
- `StorageModule` imports Firebase; `FirebaseModule` provides FirebaseService.
- `BookingModule`, `PaymentsModule`, `ChatModule`, `LeaseModule` and `PropertyVisitsModule` depend on notification and/or push-notification modules.
- `PushNotificationsModule` registers `NotificationOutboxWorker` as a provider alongside the request-facing service.
- `AdminModule` imports `SocialMediaModule` and `AdminAuditModule`; therefore the social publishing, scheduler and media-storage providers are pulled into the Admin module graph even when the request only targets an admin endpoint.
- `SocialMediaModule` registers social controllers, provider publishing services, YouTube, media storage, Remotion, processor and campaign scheduler together. It is not a safe Worker request-path module as currently composed.
- `UploadsModule` imports Storage and its controller uses Express/Multer multipart handling (see prior upload audit).
- `AdminBillingModule` registers three controllers, including the previously identified PostgreSQL-specific/schema-drift `AdminPlanConfigController`.

### Prisma provider duplication

Both `DatabaseModule` and `PrismaModule` are marked `@Global()` and each declares its own `PrismaService` provider. In addition, Membership, Invoices, PremiumListings and UserDevices declare `PrismaService` directly in their providers. This means the current Nest graph can instantiate multiple PrismaService providers/pools rather than a single canonical provider. Before a Worker composition is built, consolidate the provider behind one platform-specific database module/token and inject it consistently. Do not carry over Node/PostgreSQL PrismaService into D1 by aliasing alone.

### Provisional module classification

This is a source-level classification, not proof that a module is Worker-compatible. It must be followed by import-closure analysis of every controller/provider and an actual Worker bundle/runtime test.

| Module / area | Initial classification | Reason / action |
|---|---|---|
| Amenities, Favorites, Notifications, Reviews, Settings, OwnerDashboard, AppFeedback | Candidate request-path modules | Mostly ordinary request/service + Prisma paths in the prior service audit; validate all transitive imports and D1 query behavior. |
| Properties, Booking, Lease, PropertyVisits, Chat, Payments, Membership, PremiumListings, Invoices, Users, UserDevices | Conditional request-path modules | Business logic may remain, but database adapter, notification, auth, money, raw SQL and provider dependencies need platform-neutral interfaces and D1 tests. |
| Auth | Conditional / high-risk | Firebase Admin, Mail, Passport/JWT, OTP and refresh-token concurrency are transitive dependencies; split Firebase identity verification and mail delivery behind adapters. |
| PushNotifications | Split required | Keep enqueue/request-facing operations only; move outbox polling/dispatch from provider lifecycle to Queues/Scheduled Worker with DB-backed claims. |
| Admin | Split required | Admin imports SocialMediaModule; separate moderation/audit request services from social publishing/scheduler providers. |
| AdminBilling | Blocked pending reconciliation | AdminPlanConfigController uses PostgreSQL-only raw SQL and fields absent from final Prisma MembershipPlan model. |
| Uploads, PropertyImages, Storage | Split required | Express/Multer file types and Firebase Storage currently cross module boundaries; use Fetch multipart/platform-neutral byte streams and private R2 adapter for property media. |
| SocialMedia | Not in Worker request bundle as a whole | Process-local scheduler, provider APIs, Firebase/GCS media storage, Node DNS/fs and YouTube filesystem streaming. Split read/status endpoints from queued publishing/media jobs. |
| Firebase, Mail | Adapter boundary required | Firebase Admin and Nodemailer must be proven against Worker runtime or moved behind dedicated service/queue adapters; preserve existing product/email policy. |
| Health | Small adaptation | HealthService uses process uptime; expose Worker/dependency health without Node process assumptions. |
| Database, Prisma | Replace for D1 composition | Duplicate global PrismaService providers and PostgreSQL-specific lifecycle/client assumptions. |
| OTP | Review before inclusion | Determine whether any active endpoint still requires it; do not infer it can be removed solely from product sign-in policy. |

### Dependency and module-registration audit limitations

This pass inspected AppModule, main bootstrap, package manifest, and module declarations for the principal API and integration modules. It establishes direct registration and several transitive edges, but it does not yet prove the full import closure of every provider, identify every orphan module/provider, or prove Worker compatibility of third-party packages. In particular, module declaration files do not reveal all constructor-injected dependencies, dynamic imports, runtime-only requires, or package export conditions.

Next required audit: build a source-level import and DI closure for every AppModule controller/provider, identify modules/providers not reachable from AppModule, then verify the proposed minimal Nest-on-Hono adapter with a Worker bundle and smoke test. Keep application code and production resources unchanged until that evidence exists.

No application code, dependency versions, database, Firebase, R2, DNS, or production resources were modified in this audit.


## Controller/provider import-closure spot audit (2026-12-03)

### Candidate request modules: deeper source inspection

A targeted pass inspected controller/provider imports and constructors for Amenities, Favorites, Notifications, Reviews, Settings, OwnerDashboard, Users, AppFeedback and Health. This confirms that the earlier “candidate” classification is only provisional:

- Amenities, Notifications, Reviews and AppFeedback services have relatively small direct dependency surfaces (Prisma + DTO/serialization code). Their controllers use Nest decorators/guards. These are good first candidates for a minimal Worker composition after PrismaService is replaced with a D1-compatible provider and guards/request context are adapted.
- FavoritesService reads `process.env.PROPERTY_MARKETPLACE_ENABLED` at runtime. Replace ambient process configuration with injected typed configuration/Worker env binding; do not leave a Node process global assumption.
- NotificationsController imports Express `Request` as a type. A type-only import is erased from runtime output, but its request/user typing is still coupled to Express. Replace with a platform-neutral authenticated request principal/context type shared by Express and Fetch adapters.
- SettingsService imports `bcrypt`, Node `crypto.randomUUID`, and StorageService. `bcrypt` relies on native Node bindings and must not be assumed Worker-compatible; validate password-hash compatibility before choosing a Web Crypto/WASM implementation. The Node crypto UUID import should be replaced by the Web Crypto global `crypto.randomUUID()` where supported or a small injected ID provider. StorageService is currently Firebase-backed, so Settings is not a pure Worker module until that dependency is abstracted.
- UsersService depends on AdminAuditService. The audit service's transaction-client typing and transaction semantics must be reviewed against D1 before Users can be considered portable.
- HealthService reads `process.env` and `process.uptime()`. Replace environment reads with Worker bindings and uptime with Worker/dependency health semantics; process uptime is not a stable Worker concept.
- OwnerDashboardService has a narrow direct Prisma dependency in the inspected files; still subject to D1 query compatibility and shared auth/guard adaptation.

### DI and shared cross-cutting closure

The candidate controllers commonly use `JwtAuthGuard`, `RolesGuard`, `CurrentUser`, throttling decorators, and global App Check / throttling guards. These are part of the request-path closure, not optional infrastructure. Worker work must explicitly port/validate:

- JWT verification and request principal population without relying on Express request objects or Passport's default Express integration.
- Firebase App Check verification through a Worker-compatible verifier/adapter (or a trusted upstream verification boundary), preserving enforcement mode and failure behavior.
- Throttling with a distributed store/Cloudflare-native policy; process-local in-memory throttling is not sufficient across isolates.
- ValidationPipe/class-validator behavior, exception mapping, serialization and request ID/logging interceptors in a Fetch-compatible adapter.
- CORS, host/origin allowlists, raw request body preservation for Razorpay webhook signature verification, and body-size limits.

### Additional portability blockers confirmed

- `bcrypt` is present in SettingsService and is a native Node dependency; password hash generation/verification needs a proven Worker-compatible implementation and backward-compatibility test vectors before changing algorithms.
- Several modules directly provide `PrismaService` instead of importing one shared database module. This makes it easy to accidentally create duplicate clients and prevents clean runtime substitution. Introduce one explicit database token/interface and platform-specific providers.
- A module may be free of Node imports itself but still be blocked by a global guard, shared decorator/strategy, database provider, or imported module. Compatibility must be decided on the full Nest DI closure, not just the leaf service.

### Scope and confidence

This was a focused import/constructor inspection of a subset of registered modules, not a repository-wide static dependency scan. It does not establish that the candidate modules can boot in Workers, and it does not classify every provider in the remaining modules. No package was bundled, no Worker runtime was invoked, and no production service was changed.

Next audit: inspect the remaining registered modules (especially Auth/JWT/App Check, Properties/Storage/Uploads, Booking/Payments/Lease/Chat, Admin/AdminAudit, Membership/Invoices/UserDevices and push outbox) at controller/provider constructor level; then build a reproducible import-closure report and minimal Worker bundling spike.


## High-risk request-module import-closure audit (2026-12-03)

A targeted controller/provider inspection covered Auth, Properties, Booking, Payments, Chat, Lease, Admin/AdminAudit, Firebase, Mail and PushNotifications. This is not yet a complete import closure or runtime proof.

### Auth and identity

- `AuthService` directly imports Node `crypto`, native `bcrypt`, Nest `JwtService`, ConfigService, FirebaseService, MailService, OtpService and PrismaService. Node crypto random-byte/hash operations and bcrypt must be replaced or isolated behind proven Worker-compatible adapters. Preserve existing password and refresh-token hash compatibility; do not silently change stored password hashes.
- Firebase identity verification is currently performed through Firebase Admin Auth (`getAuth().verifyIdToken(...)`). Firebase Admin initialization and Auth SDK compatibility are not established for Workers. Put token verification behind an explicit identity-verifier interface and test issuer, audience, revocation and claims behavior.
- Signup OTP and welcome/password mail flows depend on MailService/Nodemailer. Keep the current product email policy; either prove SMTP/Nodemailer support in the selected Worker runtime or dispatch through a dedicated mail service/queue without changing message semantics.
- Refresh-token rotation still uses the PostgreSQL row-locking transaction described above. This is a hard correctness blocker; conditional token consumption/unique constraints and concurrent refresh tests must replace the lock semantics.
- AuthModule imports Firebase, Mail, OTP, Storage, Passport and JWT. The complete Auth module cannot be classified as Worker-ready by adapting only AuthService; strategy/guard and storage dependencies also belong to its closure.

### Properties, booking, lease and chat

- PropertiesService directly depends on PrismaService, StorageService and PushNotificationsService, reads `process.env.PROPERTY_MARKETPLACE_ENABLED`, uses groupBy and array/callback transactions. It needs injected Worker configuration, a platform-neutral private-media interface, and D1 query/atomicity tests.
- BookingService relies on conditional `updateMany` state transitions and a transaction around booking creation/property availability. Preserve affected-row checks and prove competing booking attempts cannot both succeed under D1.
- LeaseService has read-before-create and separate lease/property state writes (not all grouped atomically in the inspected implementation). Add uniqueness/conditional state enforcement and failure-recovery tests; do not assume a D1 port automatically fixes the existing race window.
- ChatService reads marketplace configuration from `process.env`, creates a message and updates conversation activity as separate writes, and uses an array-form transaction for message page/count. Decide whether the two message writes require atomicity and test partial-failure behavior. Notifications and push remain transitive dependencies.
- These modules may retain domain logic, but they are not ready to be included in a Worker composition until database, configuration, storage and notification boundaries are separated.

### Payments and raw request body

- PaymentsService imports the Node `razorpay` SDK and Node `crypto` HMAC/timing-safe comparison, uses `Buffer` for signature comparison and parsing, reads secrets from `process.env`, and uses `setTimeout` for retry backoff. The Razorpay SDK and its transitive Node dependencies are not proven Worker-compatible.
- A Worker adapter must preserve the exact raw request bytes for webhook HMAC verification before JSON parsing. PaymentsController currently reads `req.rawBody`; the Hono/Fetch boundary must provide an equivalent immutable byte buffer and reject missing/altered raw bodies.
- Payment event deduplication, payment/booking/property/invoice atomic updates, and provider-side verification remain correctness requirements. Use Web Crypto HMAC/constant-time comparison where suitable, and a fetch-based Razorpay adapter or isolated provider service only after signature, order, amount, currency and captured-status parity tests.
- Retry/backoff that must survive request termination belongs in a durable queue/workflow; do not retain arbitrary timer-based retries in a Worker request.

### Firebase, push and notification outbox

- FirebaseService imports Firebase Admin App, Auth, Messaging and Storage SDKs and uses Node crypto UUID generation. This combines identity verification, FCM delivery and object storage in one provider. Split these capabilities into separate interfaces/adapters so the Worker request path does not transitively import Firebase Admin Storage when it only needs identity or notification enqueueing.
- PushNotificationsService imports Node `crypto.randomUUID` and exposes Prisma transaction-client coupling. Replace with Web Crypto/injected ID generation and move atomic persistence into a repository method.
- NotificationOutboxWorker implements Nest module init/destroy lifecycle hooks and starts a process-local `setInterval`; it also contains PostgreSQL-specific claim SQL. Do not register this provider in the Worker request graph. Use Queues/Scheduled Worker plus D1 lease/claim operations and idempotent FCM delivery.
- Firebase Admin FCM and Storage compatibility has not been proven. Keep private property-media R2 migration separate from profile-image storage; this audit does not authorize moving profile images to R2.

### Admin and audit

- AdminModule imports SocialMediaModule and AdminAuditModule. AdminAuditService uses PrismaService and exposes a Prisma.TransactionClient method, so moderation requests transitively pull an audit persistence abstraction that is still Prisma-specific.
- Separate moderation/search/audit request services from social publishing, scheduling, media storage and YouTube provider services. Do not import the existing broad AdminModule/SocialMediaModule graph wholesale into a Worker.
- Admin approval/moderation state transitions must preserve the existing transaction/authorization invariants. The current inspection did not establish a complete Admin provider closure.

### Confirmed Worker boundary work before prototype

1. Define platform-neutral interfaces for database operations, identity verification, password hashing, mail delivery, push enqueue/delivery, private media storage, configuration, IDs and authenticated request context.
2. Keep Node-specific implementations for Cloud Run and add separately tested Worker implementations; do not change existing production providers in place.
3. Exclude NotificationOutboxWorker, Firebase Admin Storage, Nodemailer, Razorpay SDK and social publishing providers from the initial Worker request bundle until each has a verified adapter.
4. Add parity tests for password hashes, Firebase token claims/revocation, JWT claims, Razorpay webhook raw-body signatures, payment idempotency, concurrent booking/refresh/lease transitions, and private media authorization.
5. Run a real Worker bundle/runtime smoke test only after the minimal module composition and adapters are explicitly approved.

No application code, dependencies, database, Firebase, R2, payment provider, DNS or deployment resources were changed or invoked during this source audit.


## Repository tree and orphan-candidate scan (2026-12-03)

The Git tree API returned a complete, non-truncated tree containing 247 TypeScript files under `backend/src/`. The tree was used to enumerate all source paths and inspect the application composition root plus selected legacy/provider files. This pass is a repository-tree and targeted reference scan, not a complete parsed import graph: GitHub code-search responses for exact symbol searches returned zero results with `incomplete_results: true`, so absence of a search result is not evidence that a symbol is unused.

### Directly observed registration and legacy candidates

- `AppModule` directly registers the application feature modules, global throttling and App Check guards, and both DatabaseModule and PrismaModule. It also configures ServeStatic from `process.cwd()/uploads`; this confirms the current AppModule is not an appropriate Worker composition root.
- `SocialMediaContentModule` exists and exports CaptionService, HashtagService and ContentValidatorService, but it is not imported by the inspected `SocialMediaModule` or `AppModule`. Treat it as a provisional orphan module pending complete import-reference verification.
- `VideoService` directly injects VideoGeneratorService and VideoTemplateService and uses local filesystem plus FFmpeg/FFprobe. The active `SocialMediaModule` registers RemotionVideoService and VideoTemplateService, not VideoService or VideoGeneratorService. Treat VideoService/VideoGeneratorService as legacy/unregistered candidates, not confirmed deletions; perform a complete source, test, script and external invocation scan before retirement.
- `uploads/multer.config.ts` defines a diskStorage Multer configuration writing to `./uploads/temp`. The inspected UploadsModule does not import it; the active UploadsController still uses its own Express/Multer memory upload path. Treat this config as a likely unused legacy artifact, but do not delete until all imports/config references are proven absent.
- `modules/testing/phase30-security.spec.ts` is a Jest regression suite importing services directly. It is test-only and should not enter any production Worker bundle; retain it in the Node test lane unless test organization is intentionally changed.
- The active SocialMediaModule registers a broad provider set including CampaignSchedulerService, SocialMediaStorageService, YouTubeService, FacebookService, InstagramService, PublishingService, SocialMediaProcessor and RemotionVideoService. It does not register the legacy VideoService/VideoGeneratorService or SocialMediaContentModule in the inspected module declaration.

### Worker composition implications

1. Create a new minimal Worker composition root rather than importing AppModule. Explicitly register only approved request controllers/providers and Fetch-compatible guards/interceptors.
2. Exclude static serving, Multer/Express uploads, NotificationOutboxWorker, SocialMediaModule and all Node media/publishing services from the initial Worker graph.
3. Keep provisional orphan candidates in place until a reliable full-reference scan covers TypeScript imports, dynamic imports, reflection/module metadata, scripts, tests, build configuration and external operational entrypoints.
4. Generate a machine-readable import graph and compare it against Nest module registrations before the first Worker bundle. The current source-level spot checks cannot certify absence of dynamic or string-based loading.

### Scope and limitations

- The complete Git tree contained 247 backend source TypeScript files; this does not mean all 247 file contents were parsed.
- The GitHub code-search API returned incomplete results for exact symbol lookups. No “unused” or “safe to delete” conclusion is based solely on those results.
- No source file, application code, dependency, database, Firebase, R2, DNS or deployment resource was modified during this scan.


## Static Worker request-graph boundary assessment (2026-12-03)

This assessment combines the complete repository tree, the actual `AppModule` import/registration list, TypeScript build configuration, package manifest, and representative feature-module declarations. It is a manually verified first-pass boundary map; it is not a generated, exhaustive transitive import graph.

### Build and composition facts

- Backend TypeScript uses `module: node16`, `moduleResolution: node16`, `target: ES2022`, Node/Jest ambient types, decorators and emitted decorator metadata. The current build is Nest CLI with webpack disabled. These settings describe the existing Node build and do not prove Cloudflare Worker bundler compatibility.
- The package manifest directly includes `@nestjs/platform-express`, `@nestjs/serve-static`, `multer`, `bcrypt`, `firebase-admin`, `googleapis`, `nodemailer`, `razorpay`, `sharp`, AWS SDK S3 packages and other Node-oriented integrations. A minimal Worker bundle must be checked for accidental transitive imports, not merely whether a module is registered.
- AppModule imports both DatabaseModule and PrismaModule. Both are `@Global()` modules and each independently provides and exports a PrismaService. This confirms duplicate global database providers in the current root.
- ReviewsModule directly provides its own PrismaService instead of importing the global DatabaseModule. Other inspected candidate modules import DatabaseModule. This reinforces the need for one explicit platform database token/provider rather than relying on Nest global-module resolution.

### Candidate minimal request graph (provisional)

The smallest useful first Worker proof should not attempt to expose the complete RentItEase API. Start with a small read-only vertical slice and add features only after compatibility is demonstrated.

| Candidate | Current module evidence | Worker treatment |
|---|---|---|
| Amenities | Imports DatabaseModule; controller/service pair | Good first read-only candidate after D1 repository/provider and request validation are wired |
| Favorites | Imports DatabaseModule; service reads marketplace feature configuration | Candidate after configuration is injected instead of reading process.env |
| Notifications | Imports DatabaseModule; controller/service pair | Candidate for read operations only; do not include outbox worker or FCM provider |
| AppFeedback | Imports DatabaseModule; controller/service pair | Candidate after request context, validation and D1 provider are adapted |
| Reviews | Directly provides PrismaService; aggregate/groupBy usage audited earlier | Defer until provider consolidation and aggregate parity tests |
| Health | Uses process uptime/environment in current service | Replace with Worker-aware health/dependency checks |
| Auth | Imports Firebase, Mail, OTP, Storage, Passport and JWT | Exclude from first slice; high-risk adapter work remains |
| Properties / Booking / Payments / Lease / Chat | Cross-module storage, push, payment and transaction dependencies | Exclude from first slice; require dedicated vertical-slice and concurrency tests |
| Admin / SocialMedia / Uploads | Broad transitive provider graph, Node media and Express upload dependencies | Exclude from request graph; split into separate services/jobs |

The table is a candidate ordering, not a claim that any candidate module is already Worker-compatible. All routes still require compatible authentication/App Check/throttling policy before they can be exposed.

### Required Worker root shape

- New Worker root must be independent of AppModule and must not import it transitively.
- Hono owns the Fetch request/response boundary. Nest controllers/providers may be retained only where their dependency closure is Worker-safe and their request abstractions are platform-neutral.
- Do not import ServeStaticModule, Express platform adapters, Multer, Firebase Admin Storage, SocialMediaModule, NotificationOutboxWorker, or Node media processing into the first bundle.
- Replace the current dual Prisma globals with a single injected database abstraction and a D1-specific implementation. Keep the existing Node/PostgreSQL composition intact.
- Implement request validation, exception mapping, CORS/host allowlist, App Check, JWT verification and distributed throttling explicitly at the Worker boundary; do not assume current global APP_GUARD behavior transfers automatically to Hono.
- Use a static bundler metafile/module graph from the actual Worker build to detect Node built-ins and disallowed packages. A source-level module table cannot replace this evidence.

### Evidence still required before implementation

1. Automated TypeScript import graph covering static imports, re-exports, type-only imports, dynamic imports, tsconfig aliases and Nest module metadata.
2. Worker bundler metafile for the proposed minimal entrypoint, with zero unintended Node built-ins and no Express/Firebase Admin/Nodemailer/Razorpay/media dependencies in the first read-only slice.
3. Nest DI smoke test under the selected Worker runtime for each retained provider.
4. Route-level parity tests for response status, JSON shape, validation errors, auth context and App Check behavior.
5. D1 local migration and read/write tests for each included repository method.

No application code, dependency manifest, database, Firebase, R2, payment provider, DNS or deployment resource was changed. This is documentation-only boundary analysis; no Worker bundle or runtime test has yet been executed.


## Hono/Nest reuse feasibility: first service/controller slice (2026-12-03)

A source inspection of Amenities, Favorites, Notifications, their DTOs, PrismaService and JwtAuthGuard refines the proposed Worker composition strategy.

### Reuse boundaries confirmed

- Nest controller decorators describe routes for the Nest HTTP adapter; Hono will not discover or execute those routes. The Worker must register Hono routes explicitly and map route parameters, query values, bodies, authenticated principal, status codes and exception responses.
- Existing controller methods are ordinary class methods and can in principle be called directly after explicit construction. This does not require bootstrapping the Nest Express HTTP adapter. It does require preserving the service/controller dependency graph and applying equivalent validation/authorization at the Hono boundary.
- A Nest standalone application context is a possible DI experiment, but it is not yet selected: it may still pull Nest lifecycle behavior and runtime dependencies into the Worker, and cold-start/instance lifecycle must be tested. Prefer a small manual/factory composition proof before committing to full Nest DI.
- Current `PrismaService` extends generated `PrismaClient`, calls `$connect()` in `onModuleInit`, logs PostgreSQL, and uses `process.on('beforeExit')` for shutdown. It cannot be reused unchanged as a D1 Worker provider. A D1-specific Prisma client/provider and explicit lifecycle strategy are required.
- `JwtAuthGuard` extends `@nestjs/passport` `AuthGuard('jwt')`; it is not a Hono middleware. The Worker must verify tokens in a Fetch-compatible adapter and attach a normalized principal. Existing JWT claim/issuer/expiry semantics must be preserved.
- DTO validation currently relies on class-validator/class-transformer and Nest's global ValidationPipe (configured in the Node bootstrap). Hono does not apply this automatically. The Worker must explicitly transform and validate DTOs, including notification pagination defaults/ranges and amenity name constraints.
- Existing Prisma response serialization imports `Prisma.Decimal` from `@prisma/client`; confirm the generated D1 client's Decimal/runtime behavior before sharing this utility.

### Candidate-specific blockers

- Amenities `findAll()` performs a lazy default-row seed when the table is empty. A Worker GET may therefore perform writes; the D1 path needs a concurrency-safe, idempotent seed strategy or a migration/seed-time initialization. Existing create also performs a find-then-create duplicate check, which races under concurrent requests; preserve a unique constraint and map its violation.
- Favorites uses `process.env.PROPERTY_MARKETPLACE_ENABLED`, Prisma property/favorite queries and a unique composite key. Inject Worker bindings/configuration instead of process.env. The service requires verified JWT principal data and property visibility semantics.
- Notifications list performs Prisma array-form `$transaction` for list/count/unread count; create performs callback-form `$transaction` to atomically create notification and outbox record. The D1 adapter does not provide ordinary callback transaction semantics, so this service is not a first-slice candidate until its consistency model is redesigned and tested. The notification outbox worker must remain outside the request graph.
- Notifications controller uses an Express Request type to access `req.user`. This type import is erased at runtime, but the controller contract remains coupled to Express. Change to a platform-neutral principal/request context before sharing that controller, or use an explicit Worker route adapter.

### Composition options and current recommendation

1. **Do not boot the current AppModule or Nest Express application inside Workers.**
2. **First prototype:** Hono Worker entrypoint with an explicit route registry and a minimal platform-neutral service composition factory. Reuse domain services only where their constructor dependencies can be supplied by a D1 repository/provider; manually call controller methods only after validation and principal mapping are explicit.
3. **Avoid forcing the existing concrete PrismaService into D1.** Introduce a platform-neutral database/repository boundary in a later approved implementation step, while preserving the PostgreSQL provider and current Node bootstrap.
4. **Do not add Hono/D1 dependencies or create runtime code in this audit step.** The current package manifest does not declare Hono or `@prisma/adapter-d1`; dependency/version compatibility and generated-client configuration must be established before a build proof.
5. **First endpoint proof should be a genuinely read-only, no-auth endpoint with a direct repository method**, not Amenities list (which may seed), Favorites (JWT + env), or Notifications (transactions). Inspect Health and/or a purpose-built minimal probe endpoint, then prove bundling and D1 access.

No application code or package dependencies were changed. No Worker build/runtime proof has yet been run.


## Health endpoint suitability for the first Worker probe (2026-12-03)

Inspected `backend/src/modules/health/health.controller.ts`, `health.service.ts`, `health.module.ts`, the root `AppController`/`AppService`, and the current `AppModule`.

### Findings

- Existing Nest `GET /health` is a simple no-auth controller/service pair and does not query Prisma, Firebase, storage, or external providers.
- `HealthService.getHealth()` returns `status`, `service`, `version`, `environment`, `timestamp`, and `uptime`. It reads `process.env.APP_ENV`/`NODE_ENV` and calls `process.uptime()`; these Node process APIs should not be copied into a Worker implementation.
- The root `AppController` is not an appropriate first Worker reuse target. It imports Express `Response` and uses `response.type(...).send(...)` for legal HTML routes. `AppService.getHello()` is trivial, but the root controller also owns privacy, terms, and account-deletion pages.
- `AppModule` confirms the root dependency graph is unsuitable for the first Worker probe: it registers ServeStatic using `process.cwd()/uploads`, Express/Nest feature modules, both database modules, global throttling and App Check guards, plus the broad SocialMediaModule and integration graph.

### Recommendation

- Keep the existing Cloud Run/Nest `GET /health` behavior unchanged during the migration.
- For the initial Worker runtime proof, add a separate small Hono `GET /health` route in the Worker-specific entrypoint, independent of AppModule and Nest DI. Preserve stable response fields where useful; source environment from Worker bindings and omit or explicitly redefine process uptime rather than fabricating an equivalent.
- Follow with a separate D1 binding smoke check (for example, a read-only `SELECT 1`) so runtime health and database connectivity are independently observable. Do not make the liveness route depend on D1 unless the intended health contract is explicitly readiness rather than liveness.
- This is a recommendation only. No Hono code, dependency, route, or deployment was added, and no Worker bundle/runtime test has yet been executed.


## Existing Wrangler/Cloudflare Worker configuration audit (2026-12-03)

Inspected the complete Git tree for Wrangler/Worker/deployment files, then read `wrangler.jsonc`, `worker.js`, `.github/workflows/cloudflare-web-deploy.yml`, `.github/workflows/deploy_web.yml`, and `backend/package.json`.

### Confirmed current deployment boundary

- The repository already has a Cloudflare Worker, but it is the **website delivery/SEO Worker**, not the NestJS backend API.
- Root `wrangler.jsonc` names the Worker `rentitease`, sets `main: worker.js`, and binds static assets from `./mobile_app/build/web` using `ASSETS` with SPA fallback. It currently declares no D1 database binding, R2 binding, Hono entrypoint, or API-specific environment.
- Root `worker.js` handles the public landing page, legal/download/SEO routes, static Flutter/admin assets, sitemap/property rendering, and server-side requests to the existing production API at `https://api.rentitease.com/api/v1`. It is not an API Worker composition root.
- `.github/workflows/cloudflare-web-deploy.yml` builds Flutter web and deploys the root Wrangler Worker. Its push/PR triggers are restricted to `main` and website-related paths; workflow_dispatch can deploy the same website Worker.
- `.github/workflows/deploy_web.yml` also deploys the root Wrangler Worker as a production web deployment, with explicit production confirmation for manual dispatch. It is coupled to the release workflow on `main`.
- `backend/package.json` currently has NestJS/Prisma/PostgreSQL dependencies and does not declare Hono or `@prisma/adapter-d1`. No separate backend Worker package/config was found in the repository tree scan.
- The repository contains a number of Cloudflare references and SEO test scripts, but the tree scan did not identify a separate backend Worker Wrangler config or D1 migration directory. This is a tree-level observation; it is not a guarantee that no external dashboard-side resources exist.

### Recommendation

1. Do not repurpose or alter root `worker.js`, `wrangler.jsonc`, or either production website deployment workflow for the API prototype.
2. Create an isolated backend Worker project/configuration on the migration branch (for example, under `backend/worker/` with its own Wrangler config and entrypoint), with a distinct Worker name and no production route/custom-domain binding.
3. Keep the first proof minimal: Hono `GET /health`, then a separately tested D1 binding smoke route or internal test. Do not bind the production site assets or proxy production API traffic from this prototype.
4. Keep D1 database IDs and bindings scoped to a newly created staging/prototype database. Do not add real database IDs, secrets, or production resource references to this documentation-only audit.
5. Add a separate manual/branch-scoped CI lane for Worker typecheck/bundle/local D1 migration tests. Do not connect it to existing website deployment or production deploy workflows. A deploy workflow should be added only after the local proof and staging safety plan are approved.

### State

This pass only inspected repository files and updated this architecture inventory. No Wrangler config, Worker code, package manifest, workflow, D1 database, R2 bucket, route, secret, DNS record, or deployment was changed.


## Pinned dependency compatibility proposal for isolated Hono + D1 proof (2026-12-03)

Reviewed current Cloudflare D1/Hono documentation, Prisma ORM v6 D1 and Workers deployment guidance, and npm package release metadata. Also inspected the committed backend lockfile: the current project resolves both `prisma` and `@prisma/client` to **6.19.3**; it has no Hono, D1 adapter, Wrangler-local, or Cloudflare Workers types dependency.

### Proposed isolated prototype pins (not installed)

| Package | Proposed version | Scope / reason |
|---|---:|---|
| `hono` | `4.13.23` | Stable Hono v4 release; Hono documents Workers support and uses Web APIs |
| `prisma` | `6.19.3` | Keep existing backend Prisma toolchain aligned; do not upgrade the production backend |
| `@prisma/client` | `6.19.3` | Keep generated client/tooling version aligned |
| `@prisma/adapter-d1` | `6.19.3` (candidate; verify registry/peer dependencies before install) | Must match Prisma v6 line; D1 adapter remains Preview |
| `wrangler` | `4.169.1` | Local project CLI pin, avoiding unpinned `npx wrangler`; current v4 line |
| `typescript` | existing backend lockfile resolution | Avoid a TypeScript upgrade during the runtime proof |

Do not add `@cloudflare/workers-types` by default. Prefer Wrangler-generated binding declarations (`wrangler types`) for the isolated Worker if the installed Wrangler version provides the needed types; add a separately pinned type package only if the generated declarations are insufficient. Keep the Worker dependencies in its own package manifest/lockfile rather than modifying the production backend package or lockfile.

### Prisma D1 generator/configuration implications

- Use a separate SQLite datasource schema; do not change `backend/prisma/schema.prisma` or its PostgreSQL generator.
- For Prisma v6, use the v6 D1 adapter setup and validate its exact generator flags against the pinned versions. The engine-less client option (`engineType = "client"`) is available from Prisma v6.16; it requires a driver adapter. Prisma's v6 D1 guide still labels D1 support Preview.
- D1 schema changes should be generated from the separate SQLite schema with `prisma migrate diff`, then tracked/applied as Wrangler D1 SQL migrations. Do not reuse the PostgreSQL migration directory or migration lock.
- Wrangler's JSONC config is Cloudflare's recommended format. Keep a separate backend Worker config with a distinct Worker name, no production route, and no production D1 identifier.

### Critical transaction blocker (stronger than a normal adapter caveat)

Prisma's current v6 D1 documentation explicitly states that D1 transactions are not supported. With the D1 adapter, implicit and explicit Prisma transactions are ignored and execute as individual queries, so ACID guarantees are lost. This is not merely a limitation on callback-style `$transaction`; array-form and implicit transactional operations must also be treated as unsafe until proven otherwise.

Consequences for this application:
- Do not route any existing multi-write workflow through Prisma D1 as-is where correctness relies on atomicity: payments/webhooks, membership activation, booking/lease transitions, refresh-token rotation, property submission + terms acceptance + notification/outbox, notification creation, and admin moderation.
- A successful typecheck or simple CRUD smoke test does not clear this blocker.
- Before any business module is ported, design and test an explicit D1-safe atomicity/concurrency strategy for each workflow (including conditional writes, unique/idempotency constraints, failure recovery, and race tests). If required guarantees cannot be preserved, D1 is not a safe replacement for that workflow/database.

### Decision

Proceed only with an isolated runtime spike using the candidate pins above, starting with Hono liveness and a read-only D1 query. Do not add production business services, run migrations against a remote database, or deploy. First verify that the candidate adapter version exists and its peer dependency range matches Prisma 6.19.3; if it does not, stop and compare a coordinated Prisma 7 upgrade in the isolated prototype rather than silently mixing major versions.

### Sources reviewed

- Cloudflare: D1 + Hono binding example (updated 2026-11-30): https://developers.cloudflare.com/d1/examples/d1-and-hono/
- Cloudflare: Query D1 using Prisma ORM (updated 2026-10-12): https://developers.cloudflare.com/d1/tutorials/d1-and-prisma-orm/
- Prisma ORM v6: Cloudflare D1 integration and explicit transaction limitation: https://www.prisma.io/docs/orm/v6/overview/databases/cloudflare-d1
- Prisma ORM v6: Deploy to Cloudflare Workers and engine-less client: https://www.prisma.io/docs/orm/v6/prisma-client/deployment/edge/deploy-to-cloudflare
- Cloudflare: Wrangler configuration and compatibility date guidance: https://developers.cloudflare.com/workers/wrangler/configuration/
- npm package metadata: Hono 4.13.23; Wrangler 4.169.1 line; D1 adapter is currently Preview.

No dependencies, lockfiles, schemas, Worker files, D1 databases, or deployment resources were changed in this audit.
