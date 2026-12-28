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

## 8. Canonical Property model review (schema not yet approved)

The source PostgreSQL Property model has been inspected. Its complete scalar field inventory is:

- Identity/content: id (CUID), title, description.
- Financial: price Decimal(10,2), nullable askingPrice Decimal(12,2), priceNegotiable, nullable dailyRent Decimal(10,2), dailyRentEnabled, securityDeposit Decimal(10,2).
- Transaction/lease: transactionType (RENT, LEASE, SALE, SITE_RENT, SITE_LEASE, SITE_SALE), nullable leaseTermMonths, nullable leaseRenewalTerms.
- Land/site: nullable landArea Float, nullable landAreaUnit, nullable siteFrontage Float, nullable siteFacing, nullable roadAccess, nullable zoning, nullable layoutApprovalDetails, nullable surveyReference.
- Document review: documentReviewStatus (NOT_SUBMITTED, SUBMITTED, UNDER_REVIEW, VERIFIED, REJECTED).
- Location: address, city, state, country, pincode, nullable landmark, nullable locality, nullable latitude Decimal(9,6), nullable longitude Decimal(9,6).
- Residential/property attributes: bedrooms, bathrooms, balconies default 0, floor default 0, totalFloors default 0, area Float, propertyType (APARTMENT, HOUSE, LAND, VILLA, STUDIO, ROOM, PG), furnishing (UNFURNISHED, SEMI_FURNISHED, FULLY_FURNISHED), parking, petFriendly.
- Publication/lifecycle: isAvailable default true, isVerified default false, lifecycleStatus (DRAFT, SUBMITTED, VERIFIED, PUBLISHED, BOOKED, OCCUPIED, UNAVAILABLE, ARCHIVED), displayOrder default 0, viewCount default 0.
- Ownership/timestamps/media references: required ownerId, createdAt, updatedAt, nullable videoUrl, nullable videoPublicId.

The source model indexes must be retained:
- dailyRentEnabled
- (transactionType, isAvailable, createdAt)
- (transactionType, city, isAvailable)
- (isVerified, isAvailable, createdAt)
- (isVerified, isAvailable, city, createdAt)
- (ownerId, createdAt)
- (latitude, longitude, isVerified, isAvailable)

The enum values above are copied from the reviewed PostgreSQL schema. D1 CHECK constraints must use exactly those values; adding or removing values requires explicit schema review.

### Property schema implementation status (migration 0017)

The user approved this representation for the first D1 Property slice:

- `price`, `dailyRent`, and `securityDeposit` are stored as signed 64-bit integer paise (`pricePaise`, `dailyRentPaise`, `securityDepositPaise`) with source Decimal(10,2) precision bounds (maximum 9,999,999,999 paise) enforced in SQL.
- `askingPrice` is stored as signed 64-bit integer paise (`askingPricePaise`) with the source Decimal(12,2) precision bound enforced in SQL.
- `latitude` and `longitude` are stored as signed integer microdegrees (`latitudeMicrodegrees`, `longitudeMicrodegrees`) with valid geographic range checks. API/repository mapping must divide by 1,000,000 when exposing decimal-degree values.
- `area`, `landArea`, and `siteFrontage` remain SQLite REAL with finite-number checks. Optional source fields remain nullable.
- Currency conversion belongs at the API/repository boundary. Never pass JavaScript `bigint` directly to `JSON.stringify`; serialize as canonical decimal strings or convert to rupees only through an explicitly precision-safe formatter.

Migration `0017_create_canonical_property.sql` introduces Property and PropertyAmenity with only the canonical User owner and Amenity relations. It preserves the seven source Property indexes, enum value sets, defaults, and cascade behavior. The Worker test route verifies BigInt paise round-trip, the Decimal(12,2) maximum, coordinate precision/ranges, enum checks, nullable land/site fields, indexes, composite join uniqueness, and owner deletion behavior. This is schema compatibility work only; it does not yet implement the NestJS property repository, public API mapping, listing authorization, submission flow, or media handling.

### Remaining Property schema blockers after migration 0017

1. Relation graph is staged. The first Property unit can introduce only the owner relation and Amenity join; Booking, Conversation, Favorite, Lease, PremiumListing, PropertyVisit, Review, SocialMarketingConsent, SocialMediaPost, PropertyEnquiry, PropertyTermsAcceptance, and PropertyImage must be introduced with their own complete model slices and exact User/Property back-relations. Do not create dangling or probe-only replacements for production relations.
3. Private media representation is not a URL migration. PropertyImage and video references must resolve to private R2 object keys/references; signed URLs are issued only after authorization. Keep the existing user-facing API contract separate from persisted object identity.
4. Submission acceptance is append-only. PropertyTermsAcceptance must record owner, property, terms version, and acceptance time for every submission and resubmission. It must not be overwritten as a single mutable property flag.
5. Lifecycle defaults differ by creation path. Preserve PostgreSQL model defaults in schema, but the Worker create repository must explicitly create server-controlled drafts as unavailable and unverified, and only move to SUBMITTED after required backend terms acceptance and validation.

The next schema unit is PropertyTermsAcceptance and the related append-only submission evidence, followed by PropertyImage/private R2 references in a separate reviewed slice. Do not add booking/social/enquiry relations until their complete model slices are ready.

## Property submission terms evidence slice (migration 0018)

Migration `0018_create_property_terms_acceptance.sql` and the Worker Prisma model now represent the canonical PostgreSQL `PropertyTermsAcceptance` model:

- CUID primary key, `propertyId`, `ownerId`, `termsVersion`, and `acceptedAt` defaulting to the database timestamp.
- Both parent relations use the source `ON DELETE CASCADE` behavior.
- Composite lookup indexes are preserved for `(propertyId, acceptedAt)` and `(ownerId, acceptedAt)`.
- A new row is created for each submission or resubmission. Previous terms versions and timestamps are retained; there is no update/upsert operation in the model slice.
- Worker local-D1 test creates two acceptance records for successive terms versions, verifies both histories and owner/property relations, checks indexes and timestamps, then verifies the source cascade behavior.

This is a schema and compatibility-test slice only. It does not yet expose a public submission API or enforce terms acceptance in a Worker property submission handler. Before that handler is implemented, its D1 write sequence must atomically validate the owner and DRAFT lifecycle, insert the acceptance row, transition the property to SUBMITTED while keeping it unavailable/unverified, and enqueue the admin push notification. Never accept a Flutter checkbox as sufficient evidence; require explicit terms version and affirmative acceptance at the backend on every submission/resubmission.


## Private PropertyImage metadata slice (migration 0019)

Migration `0019_create_property_image.sql` adds the canonical image metadata relation while applying the approved private R2 storage design:

- Persist `objectKey` only; do not persist public `imageUrl` or legacy `publicId` columns.
- Preserve `isPrimary`, `displayOrder`, `propertyId`, `createdAt`, and the exact `PropertyImageSection` enum values/default.
- Enforce unique object keys and preserve the `(propertyId, displayOrder)` lookup index.
- Property deletion cascades to image metadata. The R2 object itself requires separate lifecycle cleanup; a D1 row cascade does not delete an R2 object.
- The local-D1 probe verifies private object-key storage, absence of public URL columns, enum validation, primary/order metadata, unique key enforcement, relation loading, index presence, and metadata cascade.

This is a metadata/schema slice, not an upload or delivery implementation. No R2 binding, bucket, credentials, upload endpoint, delete operation, or signed-URL issuer is configured here. Before enabling upload/delivery, implement authenticated owner-scoped writes, validate content bytes and size, ensure object keys cannot be supplied to another owner's property, and issue short-lived signed URLs only after existing listing visibility/owner/admin authorization checks. R2 deletion must be coordinated with database updates and must not orphan a listing's media. Keep the Flutter/API response shape separate from the persisted object key.


## Private R2 GET URL signing primitive (Worker prototype)

The Worker now contains a Web-Crypto-only AWS Signature Version 4 GET presigner for Cloudflare R2's S3-compatible endpoint. It signs only `GET` requests, defaults to a 300-second lifetime, and rejects expiry values above 900 seconds. It accepts only object keys below `properties/`, rejects traversal/empty path segments and control characters, requires an HTTPS origin, and returns a path-style bucket URL. The signing secret is used only for HMAC derivation and is never placed in the URL.

The local CI probe uses synthetic credentials and verifies query fields, path encoding, signature shape, bounded expiry, traversal rejection, HTTPS enforcement, and that the secret is absent from the result. It does not contact R2 or validate credentials against a live bucket.

This is deliberately only a cryptographic primitive. It is not exposed as an application media endpoint and does not authorize users or properties. Before production use, add Firebase/JWT identity verification appropriate to the API contract, load R2 credentials from Worker secrets, verify owner/admin/public-listing visibility against D1 before signing, and implement authenticated upload through a separately reviewed path. Upload must generate object keys server-side, inspect file magic bytes and size, write R2 before inserting metadata, and compensate by deleting the just-uploaded object if the D1 write fails. Existing-object deletion must follow a committed metadata transition and durable reconciliation. No bucket, secret, production route, or live R2 object was created or changed.

## Firebase Authentication compatibility

The Worker prototype now includes a standalone Firebase ID-token verifier at src/auth/firebase-id-token.ts using the fixed Google Secure Token JWKS endpoint and Web Crypto RS256 verification. It enforces the configured project issuer/audience and validates sub, exp, iat, auth_time, and optional email claim types. Its isolated test generates a temporary RSA keypair and injects the matching JWKS; it does not use live Firebase credentials.

This verifier is intentionally not yet API authentication middleware. The next integration must source the Firebase project ID from environment configuration, extract Bearer tokens safely, map the verified UID to the canonical User record, reject missing/inactive/deleted users according to the existing auth policy, and then separately authorize each property operation. Do not use email as the sole identity key. Revocation checking and disabled-user behavior still need an explicit compatibility decision before exposing routes.


## Canonical Firebase UID resolution slice

`src/auth/canonical-user.ts` maps only a verified Firebase `sub`/UID to the canonical D1 `User.firebaseUid` unique field. The lookup returns the canonical application ID and role only when the account is active and not soft-deleted. Unknown, malformed, inactive, and deleted identities are rejected.

Email claims are not used as a lookup or account-linking key. Firebase email may be absent, changed, unverified, or match a pre-existing account; automatically attaching a Firebase UID based on email could grant access to the wrong canonical account. This slice deliberately does not create users or link accounts. Define and test an explicit account enrollment/linking policy before onboarding is implemented.

A local D1 probe verifies UID lookup, role retrieval, unknown UID rejection, inactive/deleted account rejection, and malformed UID handling using a disposable synthetic user. This is not yet request middleware and does not authenticate or authorize any property operation. Before exposing routes, compose the resolver with strict Bearer-token parsing, deployment-configured Firebase project ID, safe JWKS caching/key rotation, revocation/disabled-account policy, and per-resource authorization.


## Firebase request authentication middleware slice

`src/auth/firebase-auth-middleware.ts` adds a reusable Hono middleware factory. It rejects missing or malformed Bearer credentials, requires a deployment-provided `FIREBASE_PROJECT_ID` binding, verifies the token, resolves the verified UID to an active/non-deleted canonical User, and attaches both identity and canonical account/role to request context. It does not accept email as an account-linking key and does not auto-create accounts. Missing configuration and account-store failures are distinguished from authentication failures.

The local integration probe uses a synthetic verifier and resolver and checks missing credentials, malformed credentials, wrong auth scheme, invalid token, and successful identity/role handoff. This probe does not contact Firebase or exercise live D1 account lookup inside the middleware. The separate canonical-user probe covers the D1 resolver.

The middleware is not mounted on product API routes yet. Before route exposure, add JWKS caching with bounded freshness and one refresh on unknown key ID, define token revocation/disabled Firebase account behavior, and mount the middleware only on authenticated routes. Every property/media handler must still apply independent owner/admin/public visibility rules before returning data or signing R2 URLs. Configure the project ID through environment-specific Worker vars; it is configuration, not a secret, and is intentionally absent from checked-in Wrangler config.
