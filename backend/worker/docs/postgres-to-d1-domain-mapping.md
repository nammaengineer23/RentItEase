# PostgreSQL-to-D1 domain mapping — design decisions and unresolved compatibility

**Status:** design review artifact only. No D1 application schema, migration, data copy, or runtime adapter is created here.

**Source of truth:** `backend/prisma/schema.prisma` at the reviewed migration-branch revision. PostgreSQL remains authoritative until a separately approved D1 application schema and migration plan exist.

## 1. Portable scalar mapping

| Prisma/PostgreSQL concept | D1/SQLite candidate | Required handling |
|---|---|---|
| String / text | TEXT | Preserve exact values, casing, whitespace, and empty-vs-null distinctions |
| Int | INTEGER | Validate integer range and reject fractional input |
| Float | REAL | Define finite-number validation; test precision and round-trip for coordinates/areas/count-like values |
| Boolean | INTEGER 0/1 | Normalize at repository boundary; test defaults and boolean predicates |
| DateTime | TEXT UTC | One canonical ISO-8601 UTC representation with millisecond precision; no mixed timezone strings |
| UUID/CUID String IDs | TEXT | Generate IDs in application code; preserve imported IDs exactly |
| Enum | TEXT | Preserve exact enum names; add reviewed CHECK constraints only if all existing values and forward-compatibility policy are known |
| Json / Json? | TEXT containing canonical JSON | Parse/serialize at boundary; distinguish SQL NULL from JSON null; validate object/array shapes and size |
| String[] | TEXT containing JSON array, or normalized child table | Do not silently use comma-separated strings; choose one representation and test order, duplicates, empty arrays, and nullability |
| Decimal | unresolved: canonical decimal TEXT or integer minor units | Never map currency amounts to binary floating-point REAL without an explicit precision/range proof |

### Decimal/currency gate

The PostgreSQL schema uses Decimal for property prices, rents, deposits, invoices, memberships, premium listings, and payments. D1 SQLite does not provide PostgreSQL NUMERIC semantics. Before schema generation, choose and test one consistent strategy:

- **Canonical decimal text:** preserve decimal scale and exact textual value; arithmetic and ordering must use a decimal-safe application library or carefully reviewed SQL functions.
- **Integer minor units:** store paise for INR amounts; define currency-aware scale and migration rules before using this for multi-currency records.

Do not mix the two strategies across related financial models. Do not use REAL as a shortcut. Validate rounding, maximum values, negative/refund values, formatting, sorting, aggregation, and Razorpay amount conversion.

## 2. Defaults and update semantics

- Prisma `@default(now())`: use a reviewed SQLite UTC timestamp default only if its output matches the canonical timestamp contract; otherwise set timestamps in application code.
- Prisma `@updatedAt`: this is Prisma-client behavior, not a reliable database trigger contract. Every repository write path must set updatedAt explicitly; raw SQL and batch writes need the same rule.
- Prisma `@default(uuid())` and `@default(cuid())`: generate in application code and supply IDs explicitly. Do not rely on unsupported database functions.
- Boolean defaults: map to 0/1 and test actual generated SQL.
- Defaults must be compared against the source Prisma behavior, including omitted fields versus explicit null.

## 3. Relations and deletion behavior

Every relation must be represented by an explicit D1 foreign key and an intentional ON DELETE action. Do not infer cascade behavior from relation names alone.

| Relation family | PostgreSQL source behavior | D1 review requirement |
|---|---|---|
| User-owned records | Mostly Cascade; AdminAuditLog.admin is SetNull | Preserve each relation's exact action; admin audit history must survive admin-user deletion with adminId nulled |
| Property-owned records | Property children generally Cascade | Preserve lifecycle/media/social/enquiry/booking dependent cleanup; review whether hard property deletion is ever permitted |
| Booking / Visit / Lease / Payment | Visit→Booking Cascade; Booking→Lease/Payment Cascade | Preserve one-to-one unique constraints and FK ordering; test all cascades in an isolated D1 fixture |
| Invoice references | Payment and Membership use SetNull | Preserve invoice history when referenced payment/membership is deleted |
| Outbox | User/Notification/Outbox delivery relations Cascade | Verify deletion behavior and idempotency records; do not orphan pending deliveries |
| Social analytics | SocialMediaPost→SocialAnalyticsSnapshot Cascade | Preserve analytics cleanup when a post is removed |
| PropertyAmenity | Composite primary key; both parent relations Cascade | Preserve pair uniqueness and both cascades |
| Unrelated/legacy records | SocialCampaign.propertyId is Int and has no declared Property relation | Keep it unlinked unless a separate data audit establishes a safe relationship; do not coerce IDs or invent a FK |

Enable and verify SQLite foreign-key enforcement for every local and remote D1 connection/migration context. Add tests for each onDelete action. Never disable FK checks to make a migration succeed.

## 4. Model-specific compatibility risks

### Identity and authentication
- One complete User table must serve all features; the minimal Worker User and AuthPort*Probe tables stay test-only.
- Preserve unique email, nullable unique firebaseUid/phone, role and owner-request state, active/deleted fields, photoUrl, timestamps, and all required relations.
- PasswordResetToken stores only SHA-256 token digests. Preserve its unique token constraint and userId index; do not add a unique userId constraint without historical-data review.
- RefreshToken must retain every production scalar field and user cascade.
- Account eligibility for password reset remains unresolved; do not adopt the stricter probe predicate without an explicit policy decision and PostgreSQL parity.

### Property, media, and terms
- Preserve all property transaction types, lifecycle states, document-review states, land/site fields, nullable coordinates, and indexes.
- Preserve PropertyTermsAcceptance as append-only acceptance evidence: propertyId, ownerId, termsVersion, acceptedAt. A new acceptance must be recorded on every submission/resubmission.
- PropertyImage.imageUrl/publicId fields require a reviewed mapping to private R2 object keys/references. Never persist permanent public R2 URLs for private property photos/videos. Backend authorization must precede short-lived signed URL issuance.
- Keep profile images and chat attachments out of the R2 migration scope unless explicitly approved.
- For original property videos, preserve the R2 reference until YouTube publication is confirmed and the YouTube URL/reference is successfully persisted; only then may the original R2 object be deleted.

### Messaging and notifications
- Message attachment metadata is not itself a storage migration. Preserve attachment authorization and object lifecycle; do not assume existing publicId values are R2 keys.
- NotificationOutbox and NotificationOutboxDelivery are correctness-critical: preserve unique idempotency keys, compound uniqueness, lock fields, retry counters, due-time indexes, and atomic claim/update semantics.
- Firebase FCM delivery remains an external integration; D1 writes cannot atomically commit with FCM. Preserve outbox/retry semantics and make delivery idempotent.

### Payments and webhooks
- Preserve unique Razorpay order/payment IDs, booking/payment one-to-one relations, webhook event uniqueness, and processedAt semantics.
- D1 transaction limitations require explicit design for payment/order state transitions, webhook deduplication, and multi-row writes. Never assume a Prisma transaction call maps safely to D1 batch.
- Do not alter Razorpay amount units or signature verification while changing storage.

### Social publishing
- Preserve SocialMediaPost idempotencyKey, processingToken/processingLeaseUntil, retry timestamps/counters, and externalId.
- Preserve SocialAccountConnection encrypted token fields as ciphertext; do not expose or re-encrypt as a schema conversion side effect.
- Preserve SocialMediaSetting Json values and SocialCampaign.hashtags order.
- Keep YouTube as the public playback surface after confirmed publication; R2 remains private for originals.

## 5. D1 write-atomicity review

D1 does not support general Prisma interactive transactions. For every existing multi-write PostgreSQL transaction, classify it as:

1. One D1 batch of guarded SQL statements with a proven all-or-nothing invariant;
2. A state-machine/outbox workflow with idempotency and recovery; or
3. A feature that cannot move until a safe equivalent is designed.

Do not mechanically replace `$transaction` with sequential `.run()` calls. Build an inventory of every transaction and multi-step write in NestJS services before implementing repositories. Batch affected-row counts are observed after commit and cannot independently roll back a partially guarded logical operation.

## 6. Schema acceptance gates

Before creating the full Worker Prisma schema:

- [ ] Review every model field, nullability, default, unique constraint, index, and relation in the source schema.
- [ ] Approve Decimal storage and arithmetic strategy with exact paise/decimal round-trip tests.
- [ ] Approve JSON and String[] serialization contracts.
- [ ] Approve canonical UTC timestamp representation and millisecond precision.
- [ ] Confirm ID generation and preservation.
- [ ] Review all FK delete actions and test cascades / SetNull.
- [ ] Decide password-reset inactive/deleted account eligibility.
- [ ] Define private R2 object-key representation for property media and authorized URL resolution.
- [ ] Preserve per-submission terms acceptance records and versions.
- [ ] Inventory PostgreSQL transactions and define D1 atomicity/recovery for each.
- [ ] Confirm all external integration boundaries (Firebase Auth/App Check/FCM, Razorpay, SMTP, Google/YouTube) remain compatible.
- [ ] Generate SQL from the exact Worker Prisma version, diff it against checked-in Wrangler migrations, and run clean-database migration tests.
- [ ] Keep PostgreSQL schema/migrations untouched and do not provision or deploy remote D1 during schema design.

## 7. Next implementation unit

The next safe unit is a transaction inventory of the NestJS service layer, identifying every multi-table write and classifying its D1 atomicity/recovery requirement. Do not generate the application schema until that inventory and the storage/type decisions are reviewed.

## Safety boundary

This document is a design artifact only. No PostgreSQL schema or migration is modified; no D1 database is provisioned; no production data, secrets, API routes, DNS, or deployment is changed.
