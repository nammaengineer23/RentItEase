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


## 6. Follow-up source audit: remaining service families

The following additional service/controller files were inspected after the initial inventory. Findings below are also first-pass; complex paths should be re-read with their complete method bodies and tests before implementation.

| Service family | Observed persistence pattern | D1 implication |
|---|---|---|
| Admin user activation/deactivation/role change/delete | Multiple interactive transactions; user mutation plus audit writes and, for deletion, cleanup | Preserve atomic user-state + audit behavior where currently transactional. User deletion is a broad aggregate operation; model every dependent record and FK action, preserve audit evidence, and do not replace with an unreviewed cascade. |
| Admin property approval | Interactive transaction updates property approval/publication state and may promote owner role | One guarded atomic batch for property and owner role. Preserve approval eligibility checks and ensure owner privilege is never granted before successful property transition. |
| Admin moderation of document/review/visit states | Mostly individual updates; some state changes are followed by notifications/audit | Classify any follow-on notification/audit as outbox work; enforce allowed state transitions in guarded SQL. |
| Property image upload / primary selection | Interactive transaction clears existing primary flag and inserts images; reorder uses transactions; delete + promote replacement uses transaction | Atomic primary-image invariant. Object upload/delete is outside D1 atomicity: use staged object lifecycle and reconciliation; do not delete an R2 object until the DB reference transition commits. |
| Property video upload/delete | Object operation and Property videoUrl/videoPublicId update occur in separate steps | Treat as distributed storage workflow. For YouTube publication, preserve the R2 original until publication and YouTube reference persistence are confirmed. |
| Property visits | Single-row create/update/delete calls, with authorization and state checks in service | Use conditional state predicates to prevent stale transitions. If notifications are emitted after update, persist an outbox event in the same batch as the visit state change. |
| Property enquiries | Single-row create/update | Straightforward repository writes; preserve property/sender authorization and status transition rules. |
| Push device registration | Upsert by globally unique device token; update may reassign token to a new user | Use SQLite upsert with the exact unique token conflict target; test concurrent reassignment and ensure no duplicate token rows. |
| Push outbox creation | Existing pending event may be updated; otherwise create event. Admin fan-out creates Notification then NotificationOutbox per admin in a loop | Notification + outbox must be atomic per recipient. Prefer a batch per recipient or a carefully designed bulk insert. Partial fan-out must be retryable/idempotent; use stable idempotency keys rather than random-only keys when deduplicating a logical event. |
| Push device removal | DeleteMany by userId + token | Single guarded delete; preserve tenant/user ownership predicate. |
| User settings | Read-then-create path plus upsert; one-to-one userId unique | Use atomic upsert to avoid concurrent first-read creation races. |
| User password change | Interactive transaction updates password and deletes all refresh tokens | One guarded D1 batch; coordinate with refresh-token rotation and reset flows. |
| User account deletion / anonymization | Interactive transaction deletes devices, refresh tokens, OTP/reset tokens, notifications, favorites, feedback, reviews, settings; anonymizes authored messages; revokes social marketing consent; anonymizes user | Critical aggregate transition. Do not translate as a sequence of independent deletes. Preserve the existing anonymization semantics and audit trail. Include outbox deliveries, terms acceptances, properties, bookings, invoices and every FK dependency in an explicit policy review; avoid accidental deletion of financial/legal records. |
| Admin audit | Single insert; transaction-aware insert helper exists | Use as same-batch write when the parent action requires atomic audit. Otherwise use durable audit/outbox policy. Preserve SetNull behavior for deleted admins. |
| Reviews/favorites/amenities/feedback | Mostly single-row CRUD; review/favorites have unique user/property pairs; amenity bootstrap uses createMany skipDuplicates | Preserve unique constraints and use ON CONFLICT DO NOTHING for default amenity seeding. Review create/update must handle concurrent first submissions through unique constraint recovery. |
| Membership admin billing | Mostly individual membership/plan/listing/invoice updates; preflight checks often precede updates | Move business invariants into conditional SQL predicates or unique constraints. Preflight read then update alone is race-prone (e.g., one active membership/listing). Financial Decimal rules remain a blocker. |
| Invoices | Single create/update and invoice upsert paths | Preserve unique invoiceNumber and exact amount arithmetic. When invoice mutation accompanies payment/membership transition, batch all related writes atomically. |
| Premium listings | Single create/update and bulk expiry update | Enforce at-most-one active listing through guarded state transitions/constraints, not preflight checks alone. Expiry workers need idempotent conditional updates. |
| Social account connections | Upsert on compound (platform, accountId); AES-GCM ciphertext persisted | Preserve compound uniqueness and ciphertext exactly. Encryption key management is a runtime secret concern, not a D1 schema migration. |
| Social analytics / campaign scheduler / publishing adapters | No direct multi-row Prisma write detected in inspected files | This does not imply no database interaction elsewhere; review callers and external provider side effects. |

### Additional high-risk notes

1. **Admin deletion vs audit retention:** PostgreSQL declares AdminAuditLog.admin with SetNull, while admin service deletion also records an audit entry transactionally. D1 must preserve both the audit event and null the admin reference when the user row is deleted. Confirm ordering and audit helper behavior.
2. **Account deletion scope:** Settings service currently performs explicit cleanup plus anonymization inside one PostgreSQL transaction. This behavior needs product/legal review before mapping. Do not infer that deleting a user should cascade-delete property, booking, payment, invoice, lease, terms acceptance, or audit records merely because an FK says Cascade.
3. **Media object/database split:** image/video uploads and deletes cannot be part of a D1 batch. Define pending object records or compensating cleanup/reconciliation so failures do not leave broken references or orphaned private objects. No permanent public R2 URLs.
4. **Push fan-out:** the current per-admin Notification + outbox loop is not one global transaction. A D1 implementation should make each recipient idempotent and safely resumable; do not claim all admins were notified if only part of the loop committed.
5. **Preflight races:** admin membership/premium-listing checks and other read-then-write flows must be revalidated by guarded writes or unique indexes inside the D1 mutation. A prior SELECT is not a concurrency guarantee.

## 7. Revised completeness status

The reviewed set now includes major admin, property visit/enquiry/image, upload, settings, user/device, push, feedback, invoice, premium listing, review/favorite/amenity, and social-account/analytics/campaign/publishing service families. It is still **not exhaustive**: raw SQL, nested Prisma writes, scheduled jobs, queue consumers, event handlers, scripts, and remaining service methods must be searched and reviewed before this inventory can be called complete.

## 8. Revised next step

Perform a repository-wide static search for every Prisma transaction/raw SQL/nested write and compare results against this inventory. Then review the highest-risk complete method bodies and tests: account deletion, admin deletion/approval, property image/video object lifecycle, push fan-out/outbox, booking transitions, payment webhooks, and social publish reconciliation. Only after that should D1 repository contracts be implemented.


## 9. Targeted source-level verification: admin and push worker

The follow-up inspected complete method ranges in `admin.service.ts` and `notification-outbox.worker.ts`, plus the social-media processor and storage service. These findings refine the earlier inventory.

### Admin operations

- User activation, deactivation, and role change each use a PostgreSQL interactive transaction to pair the user mutation with `AdminAuditLog` insertion. Deactivation/demotion/deletion also enforce the “last active admin” invariant using a count inside a Serializable transaction.
- User deletion checks for owned properties and active bookings, leases, and memberships, then deletes the user and records the audit entry in the same Serializable transaction. This is stricter than a blind FK cascade and must be preserved.
- Property approval performs the property state transition and owner role promotion in one transaction. This confirms the atomic approval requirement.
- Several admin property/review/visit actions are single-row writes, but audit and notification behavior must be checked per method; not every controller operation shares the same transaction.

**D1 implication:** SQLite/D1 cannot be assumed to reproduce PostgreSQL Serializable isolation. “Last active admin” and “one owner promotion per eligible property” require a guarded write strategy, explicit serialization/coordination or a redesigned invariant (for example a durable admin-count guard row), plus adversarial concurrent tests. Pair each audit insert with the mutation in one batch where audit atomicity is required. Preserve deletion preconditions; do not let cascade behavior bypass them.

### Push notification outbox worker

The worker contains PostgreSQL-specific claim SQL using:
- a CTE selecting due PENDING/RETRY or stale PROCESSING events;
- `NOW()`, `INTERVAL`, `FOR UPDATE SKIP LOCKED`, and `UPDATE ... FROM ... RETURNING`;
- a random lock token and lease timestamp.

This SQL cannot be copied to D1. The delivery workflow also:
- creates per-device delivery rows with `createMany(skipDuplicates)`;
- claims individual deliveries using conditional `updateMany`;
- sends FCM externally, then persists SENT/RETRY/FAILED;
- deletes invalid device registrations;
- heartbeats/releases/completes events using lock-token guarded updates.

**D1 implication:** design a D1-compatible atomic claim statement/batch with deterministic due-time comparison, bounded concurrency and a unique lease token; prove two workers cannot claim the same event. Preserve per-device idempotency/uniqueness, delivery attempt counters, retry schedule, stale-lease recovery and lock-token predicates. FCM send and D1 status update remain a distributed side effect: if FCM succeeds but the acknowledgement is lost, duplicate delivery is possible unless the product accepts at-least-once delivery or adds a provider-supported idempotency strategy. Do not claim exactly-once push delivery.

### Social processor and object storage

- Social processor updates marketing consent and upserts social posts; this is not evidence that provider publishing is atomic with the database.
- Social storage performs object deletion separately from Prisma state changes. R2 operations must be coordinated by persisted object lifecycle state and reconciliation; a DB commit cannot roll back a completed R2 delete.

### Repository-wide scan limitation

A full indexed GitHub code-search attempt for transactions/raw SQL/write helpers returned no matches, so it did not provide a reliable repository-wide inventory. A broad source-file tree was enumerated, and the high-risk service files listed above were inspected, but an exhaustive static scan of all 247 TypeScript source files was not completed in this pass. In particular, search nested Prisma relation writes, raw SQL in all source and test files, scheduled jobs, CLI scripts, queue consumers and event handlers before marking this audit complete.

## 10. Newly confirmed blockers before D1 repository implementation

1. **Outbox claim SQL:** PostgreSQL `SKIP LOCKED` worker semantics require a D1-specific concurrency design and two-worker race tests.
2. **Admin Serializable invariants:** last-admin protection and admin audit pairing require explicit D1-safe guarded mutations.
3. **Push delivery guarantee:** define at-least-once vs best-effort behavior for the FCM-success/DB-failure window; exactly-once cannot be assumed.
4. **Account deletion:** preserve current preconditions and anonymization/retention policies; schema FK cascades alone are insufficient.
5. **Media lifecycle:** coordinate R2 object state and DB references with durable reconciliation.

No implementation or schema change is authorized by this inventory.

## 11. Follow-up service inspection: booking, payments, auth, property submission and settings

### Booking lifecycle

- Booking creation inserts a booking and conditionally transitions the property from PUBLISHED/available to BOOKED/unavailable inside a Serializable transaction. The conditional property update count is checked; a failed transition aborts the booking.
- Several later booking transitions use conditional `updateMany` predicates and then update property availability in separate statements in some paths. Each path must be checked for whether it is wrapped in a transaction; a conditional booking transition followed by a failed property update must not leave inconsistent state.
- Existing-booking preflight reads are not sufficient as concurrency controls by themselves. Preserve the database uniqueness/active-property constraints and test competing booking attempts.

### Payments and Razorpay webhooks

- Payment success processing pairs payment SUCCESS, booking PAID, property unavailable and invoice upsert inside one PostgreSQL interactive transaction.
- Webhook event insertion and its final `processedAt` update currently surround that business transaction as separate writes. A crash after business state commits but before marking the webhook processed is a replay scenario; the event handling must be idempotent and use a D1-safe claim/receipt design.
- Payment order creation is an external Razorpay call and cannot participate in a D1 transaction. Persisted order state and reconciliation must cover failures between provider order creation and local persistence.
- Keep amount/currency/signature validation and unique Razorpay event/order/payment identifiers. Never treat a D1 batch as a transaction with Razorpay.

### Membership and invoices

- Membership creation and invoice insertion are paired in one transaction in one path; payment confirmation pairs membership update and invoice upsert in another.
- A separate order/payment path calls Razorpay and then writes membership state separately. Review that failure window and idempotency before moving it.
- Membership limits/active-plan checks require guarded writes or a serialization strategy; application preflight alone is race-prone.

### Auth refresh rotation

- Refresh rotation uses a PostgreSQL row lock on User, reads and bcrypt-compares stored refresh hashes, conditionally consumes the matched token, then inserts the replacement token in one interactive transaction.
- D1 must replace `SELECT ... FOR UPDATE` with a compare-and-swap/guarded-write design that serializes competing refreshes and password changes. Keep token hash verification in application code, expiry strictness, current-account eligibility checks, and exactly-one-consumption behavior.
- OTP challenge replacement also uses separate delete and create operations in the inspected auth service; preserve old challenge if replacement creation fails, or adopt a single atomic D1 batch.

### Property submission and amenities

- Property submission requires accepted terms, ownership, DRAFT lifecycle and at least one image. It writes an append-only PropertyTermsAcceptance, transitions the property to SUBMITTED/unavailable/unverified, and calls admin push notification creation with the same Prisma transaction client. D1 implementation must keep acceptance + state transition + notification/outbox enqueue atomic; acceptance is required again on every resubmission.
- Property amenity replacement currently performs `deleteMany` followed by `createMany(skipDuplicates)` as separate Prisma operations, not in one transaction in the inspected method. This creates a partial-update window if insertion fails. Treat as a confirmed atomicity gap to fix before D1 migration: use one D1 batch or a safe replacement strategy, with FK/duplicate tests.
- Property update contains nested relation replacement operations; audit nested writes separately from explicit Prisma helper calls.

### Account deletion and media

- Account deletion anonymizes the user and removes selected dependent records in one PostgreSQL transaction; owned property object IDs are gathered separately for storage cleanup. Preserve the ordering and reconciliation contract so DB anonymization/deletion cannot leave orphaned private R2 objects or delete objects still referenced by retained records.
- Message anonymization, social consent revocation, token/device cleanup and user anonymization are part of the same DB unit. Keep retention/legal records outside casual cascade deletion.

## 12. Additional D1 blockers confirmed

1. Booking state transition and property availability must remain consistent under concurrent booking/payment/cancel operations.
2. Razorpay webhook receipt, business state and processed marker need replay-safe idempotency across crash boundaries.
3. Auth refresh rotation needs a D1 compare-and-swap replacement for PostgreSQL row locking.
4. Property submission acceptance + lifecycle + admin outbox enqueue must be one atomic database operation.
5. Property amenity replacement is currently a two-call non-atomic delete/create sequence and should be corrected in the existing PostgreSQL implementation before porting.
6. OTP challenge replacement and external Razorpay order creation need explicit failure/reconciliation semantics.

These findings are source inspections, not a complete audit of every method in each file.

## 13. Additional targeted inspection: leases, premium listings, invoices and social publishing

The following complete service paths were inspected after the previous update. These findings are source-level observations; no service implementation was changed.

### Lease lifecycle

- Lease creation reads a PAID booking, checks for an existing active lease on the property, creates the lease, and then marks the property unavailable in a separate Prisma call. The lease create and property update are not in one transaction.
- Complete, terminate and cancel each read the lease and validate ACTIVE status, update the lease status, then separately mark the property available. These are also split writes.
- The active-lease preflight is race-prone: two requests for different paid bookings on the same property can both pass the read before either creates an ACTIVE lease. Preserve the unique booking-to-lease relationship and add a database-enforced at-most-one-active-lease-per-property strategy (for example, a partial unique index if supported by the chosen D1 schema strategy, or a guarded property occupancy claim).
- Notifications are emitted after lease persistence and are best-effort in some paths. Where delivery must be durable, enqueue the notification/outbox event atomically with the lease/property state transition; do not call FCM inside a D1 batch.
- D1 requirement: each lease transition and its corresponding property availability/occupancy mutation must be one guarded atomic unit. Conditional status predicates must ensure only one competing terminal transition wins. Test create-vs-create and complete/terminate/cancel races.

### Premium listings

- promoteIncluded and create read membership/property/active-listing state before inserting a listing. activate reads status and membership, checks for another active listing, then updates the listing. These preflight checks do not prevent concurrent activations.
- expireDueListings is a bulk conditional update of ACTIVE listings whose endDate is due; this is naturally retryable if the status and time predicates are preserved.
- D1 requirement: enforce at-most-one ACTIVE listing per property at the database/write boundary, and guard activation against both listing's expected prior status and current membership eligibility. Preserve cancellation/expiry state rules and exact Decimal amount representation. Add concurrent activate/promote tests and idempotent expiry tests.

### Invoices

- Invoice create checks for an existing invoice by paymentId and then inserts separately. A concurrent request can pass the preflight check; preserve/enforce the unique paymentId constraint (including nullable semantics) and handle the unique-conflict result as an idempotent duplicate.
- Invoice numbers are generated from current time plus a small random suffix. Keep the unique invoiceNumber constraint and handle collisions; do not treat randomness as a uniqueness guarantee.
- findByMembership lazily creates a missing paid invoice using an upsert keyed by invoiceNumber. Preserve the stable membership-derived identity and ensure a concurrent read/create returns the same invoice.
- markPaid and cancel are single-row updates after a read. Convert status transitions to guarded updates so stale callers cannot overwrite a terminal status. Amount/tax/total must remain exact decimal values, never SQLite REAL arithmetic.

### Social publishing and media

- CampaignSchedulerService uses process-local setInterval timers and an in-memory processing flag. Those do not survive Worker isolates/restarts and do not coordinate multiple instances. Replace with Cloudflare scheduled events/Queues or another durable scheduler, with database-backed leases/claims; do not port Node timers.
- publishPost claims a post with a conditional updateMany and processing token, calls Instagram/Facebook/YouTube externally, then writes PUBLISHED/FAILED and an audit event in separate calls. Preserve token-guarded claims, retry/backoff and ambiguous-provider-outcome reconciliation. A provider may publish successfully while the response or subsequent D1 write is lost; mark such outcomes for reconciliation rather than blindly retrying and creating duplicate posts.
- SocialMediaProcessor generates/imports a video, deletes the previous stored video, updates consent, then upserts posts in subsequent operations. The current delete-before-database-replacement order can leave consent referencing a deleted object if the update fails. For the R2 property-media architecture, use staged upload -> guarded DB reference swap -> durable old-object cleanup; do not delete the prior object before the new reference commits.
- The inspected SocialMediaStorageService is currently Firebase Admin / Node-oriented (Firebase Storage SDK, node:fs, node:os, node:dns/promises). It is not Worker-compatible as written. Keep social-video storage scope distinct from the approved property photo/original property-video R2 migration decision; do not silently move social-media assets or profile/chat media as part of this audit.

### Updated priority blockers

1. Lease create/complete/terminate/cancel currently split lease and property writes; make each transition atomic and concurrency-safe before D1 port.
2. Enforce one active lease and one active premium listing per property at the database boundary, not through preflight SELECT checks.
3. Invoice payment identity and invoice number uniqueness must handle concurrent create attempts; status changes need guarded predicates.
4. Replace process-local social scheduler with durable scheduled/queue execution and persistent claims.
5. Add social provider reconciliation for provider-success/database-failure ambiguity; do not promise exactly-once publishing.
6. Reorder media replacement to commit the new object reference before deleting the old object, with durable cleanup/reconciliation.

## 14. Static persistence/runtime scan: scripts and service-family sweep

A targeted static scan was run against the migration-branch tree at commit `53fe3c9`. The tree contains 253 TypeScript/JavaScript files under `backend/src/` and `backend/scripts/`. The scan fetched and searched all 59 service/worker/processor/scheduler and script files (not all 253 files) for Prisma transaction calls, raw SQL, bulk writes, upserts, and process timers. This is a useful service-layer sweep, **not a repository-wide completion claim**. Controllers, modules, DTOs, guards, utilities, and test files still need their own pass, and nested Prisma relation writes need AST-aware or manual review.

### Additional findings from the scan

- **PostgreSQL-only test tooling:** `backend/scripts/seed-isolated-e2e-users.ts` executes `SELECT current_database(), current_user`. This is a PostgreSQL-specific environment assertion for isolated E2E seeding, not application runtime behavior. Keep it out of the Worker runtime path; create a D1-specific test setup rather than weakening its existing database safety check.
- **E2E cleanup script:** `backend/scripts/cleanup-e2e-data.ts` deletes related test notifications, invoices, premium listings, memberships, plans and properties in one Prisma transaction. Preserve the cleanup dependency order and transaction in the PostgreSQL test harness. A D1 test harness needs its own atomic cleanup implementation and must retain the explicit dry-run/confirmation guard.
- **Audit-retention script:** `backend/scripts/retention-admin-audit.ts` bulk-deletes audit records older than a configured retention period (minimum 30 days). Decide whether this remains a separate maintenance job and ensure retention policy is approved before porting it. It must not be casually invoked against production or a new D1 store.
- **Social live-verification script:** `backend/scripts/social-provider-live-verification.ts` deliberately resets a selected social post to READY, runs concurrent conditional claims, then resets it again. This is destructive test instrumentation against the selected post. Keep strict test-account/post allowlisting and never run it against production content. A D1 version should run only against synthetic staging fixtures and assert exactly one claim winner.
- **Push outbox worker:** confirmed NodeJS `setInterval` lifecycle plus PostgreSQL CTE/`FOR UPDATE SKIP LOCKED` claim SQL. The existing service's in-process `running` boolean is only local overlap prevention and cannot coordinate multiple Worker isolates. Replace with scheduled/queue invocation and D1 atomic lease claims.
- **Social campaign scheduler:** confirmed two process-local intervals (post processing and daily orphan-video cleanup) plus a process-local boolean. Both jobs require durable scheduled invocation and database-backed distributed claims.
- **Firebase and mail retry wrappers:** Firebase send and mail delivery use local `setTimeout` retry/timeout wrappers. These are not durable schedulers; retry delay can be implemented within a request/job, but the underlying Firebase Admin and SMTP/Nodemailer transport compatibility must be separately proven for Workers. Preserve the product rule that email remains limited to account/welcome and password-related messages; operational notifications remain push/in-app.
- **Listing AI and social provider clients:** use abort timeouts/retry delays. Review Worker-supported fetch/AbortSignal primitives and provider request limits; these do not require a process-local scheduler, but Node-specific dependencies in their transitive imports must be removed or isolated.
- **Other transaction/write patterns:** the scan reconfirmed the previously documented admin transactions, auth row-lock transaction, booking/payment/membership/property transactions, property-image transactions, settings/account-deletion transaction, notification/outbox bulk writes, and social post conditional claims. It did not find a new distinct multi-write aggregate beyond those already catalogued.

### Static scan scope and remaining work

The 59-file scan covered every service-like file and script path selected from the source tree at this commit. It did **not** inspect every controller/module/spec/utility file, did not run an AST-based nested-write analysis, and did not scan generated code or every migration/test fixture for raw SQL. The earlier broad GitHub code-search attempt was not reliable for this non-default migration branch. Therefore the inventory remains first-pass and incomplete.

Next audit pass should inspect all remaining source TypeScript files for direct Prisma client access outside services, raw SQL in tests/scripts, nested relation writes (`connect`, `create`, `createMany`, `deleteMany`, `set`, `upsert` inside relation data), lifecycle hooks, and hidden process/queue scheduling. Also compare all test assertions to the proposed D1 repository contracts before implementing adapters.

No application code, PostgreSQL schema/migrations, remote D1 database, production data, credentials, routes or deployments were changed by this scan.

## 15. Controller and application-composition audit: direct persistence and PostgreSQL SQL

A further pass inspected the non-service application files and controller paths that bypass the service layer. This matters because a Worker adapter that only replaces service dependencies would leave direct Prisma calls in controllers and the JWT strategy unresolved.

### Direct Prisma access outside service classes

- `AdminBillingController` directly uses Prisma for plan CRUD, membership assignment/activation/renewal/extension/cancellation, premium listing activation/cancellation/expiry, payment/invoice listings and invoice status changes. This is substantial business logic embedded in the HTTP controller, not merely request/response mapping.
- `AdminMembershipManagementController` directly reads and updates memberships and performs a preflight active-membership check before updating. It duplicates the same concurrency-sensitive active-membership invariant found in the admin billing controller.
- `AdminPlanConfigController` directly uses Prisma and also contains PostgreSQL-only raw SQL (see below).
- `AdminSearchController` directly queries seven model families with relation filters and case-insensitive contains predicates.
- `SocialMediaActivityController` directly lists social posts, conditionally cancels a post, reads it back, then creates its audit event in a separate call. Cancellation can commit while its audit event fails; move the state transition and audit/outbox record into one atomic D1-safe unit.
- `JwtStrategy.validate` directly reads User by ID and checks active/deleted state. A Worker auth adapter must provide equivalent current-user lookup and preserve these checks; JWT verification alone is not sufficient.
- Other inspected controllers primarily delegate to services and only import Prisma-generated enum/type definitions. These imports still need Worker-safe domain types or generated D1-compatible types, but do not themselves establish a runtime Prisma dependency.

### PostgreSQL-only SQL in admin plan configuration

`backend/src/modules/admin-billing/admin-plan-config.controller.ts` contains four raw SQL paths:
- List uses quoted PostgreSQL identifiers.
- Create uses positional `$1` parameters, enum cast `::"MembershipPlanCode"`, numeric cast `::numeric`, JSONB cast `::jsonb`, `NOW()`, and `RETURNING *`.
- Update performs a PostgreSQL SELECT, then an UPDATE with the same casts, `NOW()`, and `RETURNING *`.
- These statements cannot be copied to D1 SQLite. Replace with a repository/Prisma model path or explicit SQLite SQL using bound parameters, canonical timestamp values, JSON text, and a tested enum representation. Keep price exact (not REAL) and preserve unique constraints.
- The read-then-update implementation can overwrite concurrent edits; use an expected-version/updatedAt predicate or a single guarded update if lost updates matter for admin plan configuration.

### Admin billing concurrency and invariant gaps

- Manual membership assignment, activation, restore, renewal and plan changes rely on read-then-write operations. In particular, assignment and activation check for an existing ACTIVE membership before a separate write. Enforce the product's one-active-membership-per-user invariant atomically at the database boundary or through a guarded per-user claim.
- Manual premium activation checks for another ACTIVE listing before a separate update. This duplicates the premium-listing race already recorded in section 13; the invariant must be enforced by the shared database transition, regardless of whether the request comes from owner-facing service or admin controller.
- Admin invoice mark-paid/cancel, membership cancel/expire, and premium cancel/expire are unconditional updates by ID. Define allowed state transitions and use conditional predicates so stale admin requests cannot overwrite newer terminal states without an explicit override policy.
- Admin billing overview sums payment amounts by converting Decimal values to JavaScript Number. For D1 and any cross-runtime reporting, preserve exact integer minor units or decimal-string arithmetic; do not aggregate currency through binary floating-point.

### Application composition and runtime boundary

- `app.module.ts` imports the full Nest application, ServeStaticModule and `path.join(process.cwd(), 'uploads')`, plus modules whose providers include Firebase Admin, SMTP/Nodemailer, Razorpay, storage SDKs, timers and Node-specific media generation. This confirms the existing AppModule is not a Worker entrypoint candidate as-is.
- Keep the existing NestJS/Cloud Run application composition intact while the Worker uses a separate Fetch/Hono entrypoint and explicitly selected Worker-compatible dependencies. Do not try to make Workers boot the existing Express/Nest AppModule by swapping only the Prisma provider.
- `main.ts` contains Node/Nest bootstrap, listen, CORS/host policy, Swagger and environment validation. Worker routing must deliberately reproduce required API behavior (auth, App Check, throttling, error shape, CORS, request IDs and route compatibility) rather than importing the Node bootstrap.
- The plan-config raw SQL and direct controller Prisma dependencies are concrete additional refactoring work before a D1-backed API can claim route parity.

### Updated remaining static-audit scope

This pass inspected the non-service application TypeScript source and selected full controller bodies. It identified the direct Prisma paths above, but it was not a full semantic review of all 159 non-service files or all controller methods. In particular, module provider graphs, generated Prisma usage, tests, migrations, raw SQL embedded in scripts and every relation-nested write still require a final exhaustive pass. Do not label the migration audit complete yet.


## 16. Module dependency graph, nested relation writes and prototype test boundary

This pass followed the application composition and a targeted set of core service implementations. It establishes concrete Worker extraction seams, but is not a claim that every module/provider or every Prisma write has been exhaustively audited.

### Module graph findings

- The current root `AppModule` composes the full Nest application, Firebase, storage, mail, admin, billing, auth, payments, social media and other feature modules. It also mounts `ServeStaticModule` at `join(process.cwd(), 'uploads')`. This is a Node/Express application composition, not a Worker-safe dependency graph.
- `DatabaseModule` exports `PrismaService`, while a separate `PrismaModule` also exports `PrismaService`. Feature modules do not consistently use one import seam: `MembershipModule` directly registers `PrismaService`; `BookingModule` imports `PrismaModule`; `NotificationsModule` and `PropertiesModule` import `DatabaseModule`; `SocialMediaModule` imports `PrismaModule`. Consolidate persistence behind explicit repository ports for Worker code rather than trying to override all Nest providers globally.
- `AuthModule` imports Firebase and Storage modules in addition to JWT/passport configuration. `PropertiesModule` imports Auth, Storage and Push Notifications. `PropertyImagesModule` imports Storage. `PushNotificationsModule` imports Firebase and provides the outbox worker. `SocialMediaModule` provides Firebase-backed storage and the process-local campaign scheduler. These are runtime integration boundaries that need separate Worker-compatible implementations or explicit exclusion from the Worker route set.
- `StorageModule` currently imports `FirebaseModule`; it is not an R2 adapter. The property-media R2 decision therefore remains unimplemented in this module graph. Do not infer that profile photos, chat attachments or social-media assets should move to R2.
- `MembershipModule` registering `PrismaService` directly rather than importing the shared database module is an additional composition inconsistency to remove or isolate during repository-port extraction.

### Confirmed relation-nested property writes

- `PropertiesService.create` creates a Property with nested `amenities.create` entries, each connecting an existing Amenity by ID. The D1 implementation must preserve all-or-nothing property + amenity-link creation and reject invalid amenity IDs without leaving a partial property.
- `PropertiesService` amenity replacement uses nested `amenities.deleteMany` followed by nested `amenities.create` with Amenity connects. Prisma treats this as a nested write unit on PostgreSQL; it must not be translated into independent D1 statements. Use one D1 batch with guarded parent ownership/lifecycle predicates and verify the resulting link set, or retain the feature on the PostgreSQL runtime until the atomic contract is tested.
- Targeted inspection of BookingService, AuthService, MembershipService, PaymentsService, PropertyImagesService, SocialMediaService and AdminService found no additional relation-operation keys in the inspected source text beyond the property amenity writes above. This is a bounded text scan, not AST proof: helper-built data objects, generated types and other services remain in scope.

### Test coverage boundary

- The current `backend/worker/` tree contains no conventionally named `*.test.ts`, `*.spec.ts`, `*.test.js` or `*.spec.js` files. Existing Worker coverage is represented by prototype scripts/probes and workflow checks documented elsewhere in this inventory, not a complete Worker adapter integration-test suite.
- The current CI run for commit `ed9faf9b0bd9d2a7e19d142cd6a1215fa9d88b6e` completed successfully for Backend CI, Backend Worker Prototype and Flutter Fast Check. These are repository/workflow checks; they do not establish D1 schema parity, production route parity, or Cloudflare runtime compatibility.
- Before implementing the full Worker API, add executable D1 tests for each repository port: schema/migration bootstrap, FK actions, unique/nullable unique behavior, exact decimal and timestamp round-trips, nested property/amenity atomicity, guarded lifecycle transitions, concurrent claims, webhook replay, refresh-token CAS, outbox leasing, and ambiguous external side-effect recovery. Add Worker-level route tests for auth/App Check/CORS/throttling/error contract and Flutter API compatibility.

### Migration boundary decision

The evidence now supports a separate Worker API composition with explicitly selected repositories and integration adapters. It does not support booting the existing Nest `AppModule` inside Workers, nor swapping only the Prisma provider. Keep the NestJS/Cloud Run path intact while building the Worker in parallel. Prioritize persistence ports and D1 atomicity contracts before broad route migration; keep Node-only media generation, Firebase Admin/SMTP/Razorpay integrations and process-local schedulers outside the Worker until individually replaced and tested.

This pass inspected the listed module files and eight core services, not all modules, controllers, providers or relation-nested writes. The repository-wide audit remains open. No application code, PostgreSQL schema/migrations, remote D1 database, production data, credentials, routes or deployments were changed.


## 17. First D1 repository slice: Property creation and amenity atomicity contract

The first implementation slice should be Property creation plus its optional PropertyAmenity links. This is deliberately a contract and test specification, not an adapter implementation: the Worker Prisma schema currently contains only probe models, the full Property graph is not present, and a partial schema must not be mistaken for production parity.

### Existing PostgreSQL behavior to preserve

- `POST /properties` validates marketplace-specific fields, then creates a Property owned by the authenticated user.
- Creation forces `isAvailable=false` and `isVerified=false`; the schema defaults lifecycle to `DRAFT`. Client-supplied owner/approval state must not override server-owned values.
- Optional `amenityIds` are represented as nested `PropertyAmenity` creates, each connecting an existing Amenity. The Property and all links are one Prisma nested-write unit.
- The response includes owner summary, amenity details, reviews and images, then passes through the existing property serializer. A Worker route must not return raw database rows in place of this API contract.
- Property monetary fields are PostgreSQL Decimal: `price`, `securityDeposit`, optional `askingPrice` and optional `dailyRent`. They must not be persisted as SQLite REAL. Coordinate values are Decimal(9,6); `area` and `landArea` are Float and require finite-number validation.
- Amenity has unique `name`; PropertyAmenity has composite primary key `(propertyId, amenityId)`; both foreign keys cascade on delete. Preserve these constraints and exact relationship semantics.

### D1 repository port (proposed)

Expose a narrow repository operation such as `createPropertyWithAmenities(input)`, where the input contains:
- a server-generated Property ID and canonical UTC `createdAt` / `updatedAt`;
- authenticated `ownerId`;
- already validated scalar fields with money represented as canonical decimal strings (or an explicitly selected integer-minor-unit strategy, after a repo-wide currency precision decision);
- server-forced `isAvailable=0`, `isVerified=0`, `lifecycleStatus='DRAFT'`;
- a validated, duplicate-free list of Amenity IDs.

Do not accept arbitrary Prisma `data` objects or client-supplied owner/lifecycle/verification flags at the repository boundary. The service owns marketplace validation and server-owned field policy; the repository owns SQL constraints, FK enforcement and atomic persistence.

### Atomic D1 write plan

- Use a D1 `batch()` for the Property insert followed by one bound PropertyAmenity insert per supplied Amenity ID. Let real FK and composite-PK constraints reject missing Amenity IDs and duplicate links; any failed statement must roll back the entire batch.
- Validate duplicate IDs before preparing the batch to return a stable client validation error rather than leaking a raw SQLite constraint message. Do not silently drop duplicates unless the existing API contract is deliberately changed.
- With zero amenities, execute only the Property insert (still through the same repository contract).
- Do not implement this as independent `run()` calls. Do not use a preflight-only amenity existence check as the integrity boundary; an Amenity can be deleted between a preflight read and write. FK enforcement is authoritative.
- The D1 test harness must verify the batch's atomic rollback behavior with actual SQLite/D1 constraints before this port is considered usable. A batch response with unexpected `meta.changes` is an integrity failure; do not report success merely because the batch call resolved.
- Property ID generation must be collision-resistant and app-side. Timestamps must use the one canonical UTC representation selected by the domain mapping; all writes explicitly set `updatedAt`.

### Minimum executable tests before route integration

1. Create Property without amenities; assert one row, authenticated owner, DRAFT, unavailable and unverified.
2. Create Property with one and multiple valid Amenity IDs; assert exact link rows and response ordering/shape.
3. Supply a nonexistent Amenity ID; assert the batch fails and **no Property row remains**.
4. Supply duplicate Amenity IDs; assert validation failure and no Property row remains.
5. Supply a nonexistent owner; assert FK failure and no Property row remains.
6. Simulate a failure in a later amenity insert after an earlier link was inserted; assert Property and every link roll back.
7. Delete Property and Amenity independently; assert cascade behavior matches PostgreSQL.
8. Verify Decimal strings round-trip without precision loss; reject exponent/locale formatting if not part of the API contract. Verify Float inputs reject NaN and infinities.
9. Verify caller-supplied `ownerId`, `isAvailable`, `isVerified` and lifecycle values cannot override authenticated/server values.
10. Run concurrent creates with distinct IDs and overlapping amenity IDs; assert no cross-property link contamination and no partial writes.

### Schema prerequisites and implementation gate

- Do not add just Property/Amenity tables to the current probe schema and call it production-shaped. Property references User and participates in many other relations; the complete D1 model graph and FK actions must be mapped before integrating a production Property model.
- The D1 schema must include the exact Property scalar fields, defaults, enum checks, money/time representations, owner FK and required indexes, plus Amenity and PropertyAmenity constraints. Property image, terms-acceptance, booking, lease and other relations can be introduced in later bounded slices only after their FK dependency order is designed.
- Confirm whether SQLite foreign keys are enabled for every D1 connection/migration path and exercise them in the real local D1 test environment.
- Add a Worker repository test harness and route contract tests before exposing a property endpoint. Keep the existing NestJS/Cloud Run endpoint authoritative until D1 schema, atomicity, authorization and Flutter response compatibility all pass staging acceptance.

No production application code or PostgreSQL schema was changed. No D1 database was provisioned or mutated; this section records the implementation contract and its acceptance tests only.


## 18. User–Property–Amenity schema dependency and SQLite migration design

### Dependency graph

The first property-write slice has this minimum relational graph:

User (1) -> Property (many)
Property (1) -> PropertyAmenity (many)
Amenity (1) -> PropertyAmenity (many)

- Property.ownerId references User.id with ON DELETE CASCADE.
- PropertyAmenity.propertyId references Property.id with ON DELETE CASCADE.
- PropertyAmenity.amenityId references Amenity.id with ON DELETE CASCADE.
- PropertyAmenity primary key is the ordered composite (propertyId, amenityId); no surrogate ID exists.
- Amenity.name is unique.
- User's relation fields in the full PostgreSQL model also include many other domains. The current Worker Prisma schema has a minimal User used by the OTP probe and separate UserScalarProbe / AuthPortUserProbe fixtures. It is not safe to add a second model named User or to treat any probe as the complete production User model.

### Required User schema consolidation

Before creating the real D1 Property table:
1. Define one canonical Worker User model with the complete scalar fields required by auth, ownership, authorization and existing user-facing routes.
2. Resolve and replace the current minimal OTP User probe without losing its isolated test purpose (rename it to an explicitly probe-scoped model and update its relation).
3. Decide whether UserScalarProbe and AuthPortUserProbe remain isolated fixtures or are replaced by tests against the canonical User model. Avoid three competing representations of User semantics.
4. Preserve production User unique constraints on email, nullable firebaseUid and nullable phone; preserve role and owner-request enum values, timestamps, soft-delete and active-state fields. Do not infer that the full User table is only the fields in the auth port.
5. Keep all existing User domain relations in the eventual full graph. This initial property migration must not silently remove or rename fields needed by notifications, bookings, payments, leases, reviews, settings or social modules.

### Property SQLite representation decisions

- String IDs remain TEXT; generate cuid-compatible IDs in application code or use a tested UUID strategy consistently. Do not depend on SQLite random IDs that differ from current service expectations.
- Enums are TEXT with explicit CHECK constraints for exact PostgreSQL enum values. At minimum Property requires PropertyTransactionType, PropertyDocumentReviewStatus, PropertyType, FurnishingType and PropertyLifecycleStatus. Do not confuse the separate PropertyStatus enum with lifecycle status.
- Currency Decimal fields (price, askingPrice, dailyRent, securityDeposit) must use the selected exact representation, not REAL. For this slice the repository contract should use canonical decimal strings; a later integer-paise conversion would require explicit domain/API and rounding review.
- Coordinate Decimal(9,6) values require a lossless representation and scale/range checks; do not coerce through binary floating-point. The DTO currently accepts numeric latitude/longitude, so service conversion and response serialization need parity tests.
- area, optional landArea and siteFrontage are Float in PostgreSQL. Validate finite values and preserve their existing units/ranges.
- Booleans use SQLite integer 0/1 with CHECK constraints. Defaults must match the PostgreSQL schema.
- DateTime values need one canonical UTC storage/serialization format. createdAt default and explicit updatedAt behavior must be tested; Prisma's @updatedAt is application behavior, not a SQLite database trigger.
- Required scalar fields, optional fields, defaults, indexes and delete/update actions must match the source schema. Property indexes include dailyRentEnabled; transactionType+availability+createdAt; transactionType+city+availability; verified+availability+createdAt; verified+availability+city+createdAt; ownerId+createdAt; and latitude+longitude+verified+availability.

### SQLite migration ordering and integrity checks

The eventual clean D1 migration sequence must create:
1. Canonical User table and its required scalar unique/index constraints (with full schema decisions, not a probe fixture).
2. Amenity table and unique name index.
3. Property table with enum CHECKs, exact numeric/time representation, owner FK and all required indexes.
4. PropertyAmenity join table with composite PK, both FKs and cascade actions.

Before use, verify in local D1 (not merely a static SQL parser):
- PRAGMA foreign_keys / D1 connection behavior is enabled and FK violations fail.
- PRAGMA foreign_key_check returns no rows after fixture setup and after test operations.
- SQLite permits multiple NULL values for nullable unique User fields, while rejecting duplicate non-NULL values.
- Deleting User cascades to owned Property; deleting Property or Amenity cascades to join rows.
- Duplicate (propertyId, amenityId) pairs fail; the same Amenity may link to different Properties.
- Enum CHECK constraints reject unknown labels and accept every current PostgreSQL enum label.
- Numeric strings, coordinates and timestamps round-trip exactly through the chosen Prisma D1 adapter and direct SQL.
- A failure after the Property insert but during a later join insert rolls back all statements in the D1 batch.

### Explicit blocker: do not create migration 0011 yet

The current Worker schema is a stack of isolated compatibility probes, including multiple partial User representations. A migration that adds Property and Amenity against a probe-only User would validate the wrong FK contract and create a misleading schema baseline. First reconcile the User models and complete the User dependency contract, then author the clean SQLite migration and Prisma schema together, generate the client, and execute the atomicity/FK tests against local D1.

No migration file, Prisma model, application code, PostgreSQL schema, remote D1 database or production resource was changed in this step. This is a dependency and migration design record only.


## 19. Canonical User scalar foundation added (not yet a full domain User graph)

Two Worker prototype changes were committed:
- Migration `0011_create_canonical_user.sql` creates a canonical `User` scalar table with production User scalar fields, nullable unique firebaseUid/phone, unique email, role and owner-request CHECK constraints, timestamps, soft-delete/active state, photoUrl and ownerRequestStatus index.
- Worker Prisma schema now defines matching `UserRole`, `OwnerRequestStatus` and `User` models.
- The historical minimal `User` + `OtpCode` compatibility fixture is preserved by renaming its tables/models to `OtpCodeUserProbe` and `OtpCodeProbe` in migration 0011. It no longer occupies the canonical `User` table name.
- `UserScalarProbe` and `AuthPortUserProbe` remain intentionally isolated compatibility fixtures for now; they are not treated as the canonical domain User.

### Important limitations

- This is the canonical scalar foundation only. User domain relations (properties, bookings, notifications, payments, leases, settings, devices, etc.) are not yet added to the Worker Prisma model; they must arrive with their corresponding complete D1 model slices and FK dependency order.
- No property table or property-owner FK is added in this step.
- The migration relies on SQLite table rename preserving/updating the OtpCode foreign key; this must be verified by applying all migrations to a fresh local D1 database and checking sqlite_master plus foreign_key_check.
- The Prisma schema and migration have not yet been validated by completed CI at the time of this note. The workflows were observed running for the preceding migration commit; verify the final schema commit separately.
- No production data is copied, and no remote D1 database is provisioned or mutated.

Next acceptance step: run Prisma schema validation/generation and apply migrations 0001–0011 to a fresh local D1 database; verify the renamed OTP fixture still cascades, canonical User constraints/defaults work, and User nullable unique columns accept multiple NULLs but reject duplicate non-NULL values. Only after those checks should Property/Amenity tables be added.


## 20. Canonical Amenity lookup foundation added

A separate D1 model slice now follows the validated canonical User scalar table:

- Migration `0012_create_canonical_amenity.sql` creates `Amenity(id, name, createdAt)`, with a primary key and unique name constraint.
- Worker Prisma schema now contains the matching standalone `Amenity` model.
- A local Worker/D1 compatibility endpoint and CI assertions cover CUID creation, timestamp default, unique-name rejection, unique lookup and ordered list query.
- `PropertyAmenity` and the `Property` table are intentionally not added yet. This keeps the Amenity model independently verifiable and avoids introducing an incomplete Property owner relation or guessed property fields.
- No PostgreSQL schema/migrations, production data, remote D1 database or deployed Worker were changed.

Acceptance gate: require Prisma validation/generation, all migrations 0001–0012 on fresh local D1, canonical User and Amenity probes, and existing OTP/auth-token/atomicity probes to pass before introducing Property.


## 21. User device and notification relation slice

Migration `0014_create_user_devices_and_notifications.sql` adds two direct User children:

- `UserDevice`: globally unique FCM token, optional platform, User FK with cascade, and userId index.
- `Notification`: title/message, read flag, `NotificationType` enum, optional relatedId, User FK with cascade, and the four production indexes.

The local Worker probe creates two devices and two notifications, checks notification defaults/types, verifies duplicate-token rejection, then deletes the synthetic User and confirms both child tables cascade.

The production `UserDevice.outboxDeliveries` and `Notification.outboxEvent` relation counterparts are deliberately deferred to the outbox dependency slice. This migration does not create an incomplete or guessed outbox schema. The device-token uniqueness semantics and per-user ownership relation are already represented here.

No PostgreSQL schema/migrations, remote D1, production data, deployed Worker, or secrets were changed.


### Property submission and terms acceptance (D1 implementation gate)

Every initial property submission and every resubmission after an owner edit must create a fresh `PropertyTermsAcceptance` row with the authenticated owner ID, property ID, accepted terms version, and server-recorded timestamp. Do not update or upsert an earlier acceptance row. The D1 submission operation must treat the following as one logical atomic unit:

1. Confirm authenticated owner owns the property and the property lifecycle is eligible for submission (currently DRAFT after edits).
2. Validate affirmative acceptance and a supported, non-empty terms version on the server.
3. Insert a new immutable-history `PropertyTermsAcceptance` row.
4. Guarded transition of the property to SUBMITTED, retaining `isAvailable=false` and `isVerified=false`.
5. Enqueue the admin `PROPERTY_SUBMITTED` push event in the same atomic unit or through a documented idempotent outbox protocol.

D1 batch semantics and rollback behavior must be tested for all statements. A partial acceptance row without a successful lifecycle transition, or a submitted property without its acceptance evidence, is unacceptable. Rejected submissions must not create acceptance evidence. No operational email is sent; use in-app/push notification.


### PropertyImage metadata and private R2 object lifecycle

D1 stores a unique private R2 `objectKey`, never a public media URL. A PropertyImage row is authorized through its parent Property and the existing listing visibility rules. Upload, signed-URL delivery, and object deletion are separate future Worker capabilities and must not be inferred from this metadata migration.

- Upload: authenticate the owner, verify ownership and editable lifecycle, validate image magic bytes/MIME/size, generate the key server-side, then write R2 and metadata with compensating cleanup if the D1 write fails.
- Delivery: authorize the listing request first; only then mint a short-lived R2 signed URL. Do not expose permanent public bucket URLs or let clients choose arbitrary object keys.
- Delete/replace: coordinate R2 deletion with metadata replacement. Never delete an existing object before the replacement is safely stored and its metadata committed. Parent row cascades do not delete R2 objects; explicit cleanup/reconciliation is required.


### R2 signed URL primitive boundary
The isolated Worker now has a pure SigV4 GET presigner (HTTPS endpoint, `properties/` key namespace, 1–900 second expiry, no path traversal). It is a signing primitive only: no request handler calls it for user-supplied objects yet. Authorization must be performed against the parent Property before signing; never trust a client-provided object key or property ID without checking ownership/visibility. R2 uploads remain a separate saga: server-generated key, byte-level type/size validation, R2 put, D1 metadata insert, and compensating R2 delete if D1 fails. A committed DB reference swap must precede deletion of the old object.

### Firebase identity verification boundary

The new Worker verifier checks the cryptographic Firebase ID token and core claims, but does not establish RentItEase account authorization. Application middleware still needs to resolve the verified uid to the canonical User and enforce active/deleted account policy. Property access must independently check owner/admin status or public verified-and-available visibility before issuing any R2 URL. Never infer ownership from token email, request body, or an object key. Revocation checking, rate limiting, and Firebase project ID configuration are preconditions before production route exposure.


## 23. Property archive vs edit: concurrency gate

The Worker property update route rejects an already-archived property and the route contract includes a conflict response when its store reports that a guarded write affected no row. This sequential check is not, by itself, a concurrency guarantee.

A proposed Prisma `updateMany` guard was not retained: the property update payload supports nested `amenities` replacement (`deleteMany` + `create`), and Prisma `updateMany` cannot execute nested relation writes. Replacing the existing `update` with `updateMany` would therefore break legitimate amenity edits.

**Current status:** the production adapter still uses Prisma `property.update` to preserve nested amenity behavior. The archive/edit TOCTOU race remains open; the synthetic `archiveRaceRejected` case only proves route handling when a store returns `null`, not that the current Prisma adapter performs a guarded write.

Before closing this issue, implement and test a single atomic D1 operation that:
1. Applies the scalar property patch only when the row is not ARCHIVED.
2. Replaces PropertyAmenity rows in the same atomic unit when `amenityIds` is present.
3. Preserves the existing owner/admin authorization and property response shape.
4. Returns a conflict when the guarded property predicate matches no row.
5. Proves rollback when an amenity FK/unique constraint fails and proves archive-vs-edit behavior under competing writes.

Do not substitute independent Prisma writes, a read-then-write check, or a non-atomic amenity delete/insert sequence. The D1 batch implementation must inspect affected-row results and have local-D1 concurrency and rollback tests before replacing the current adapter.

