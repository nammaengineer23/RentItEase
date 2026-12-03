# D1 field-level parity audit

**Status: structural audit only; not migration-ready.**  
Compared the canonical `backend/prisma/schema.prisma` with
`backend/worker/prisma/schema.prisma` on this branch.

This pass compares model field names and Prisma field type tokens, and enum
member names, for model/enum names present in both schemas. It is a static
source audit, not a database introspection or query-compatibility test. It does
not prove parity for attributes such as `@default`, `@id`, `@unique`,
`@map`, `@@index`, `@@unique`, `@@id`, relation names, referential
actions, check constraints, generated SQL, or runtime behavior.

## Summary

- 17 canonical model names are shared with the Worker schema.
- 10 enum names are shared; all 10 have identical enum member names.
- Among shared models, no differing scalar field type tokens were detected.
- The detected field-name differences are relation fields omitted while their
  related canonical models are not yet implemented, plus the intentional
  Property money/coordinate and PropertyImage storage mappings below.
- This audit does not alter the existing inventory of 23 missing canonical
  models and 14 missing enums in [d1-schema-coverage.md](d1-schema-coverage.md).

## Relation fields not yet represented

These omissions are expected while the related aggregates remain unimplemented;
they must not be mistaken for full relation parity.

- `User`: bookings, ownerConversations, tenantConversations, favorites,
  invoices, leases, memberships, sentMessages, notificationOutboxEvents,
  premiumListings, visits, reviews, socialMarketingConsents, propertyEnquiries.
- `UserDevice`: outboxDeliveries.
- `Property`: bookings, conversations, favorites, leases, premiumListings,
  visits, reviews, socialMarketingConsent, socialMediaPosts, enquiries.
- `Notification`: outboxEvent.

## Intentional scalar/storage mappings requiring explicit conversion tests

### Property

| PostgreSQL field | Worker field | Required mapping |
| --- | --- | --- |
| price Decimal | pricePaise BigInt | INR decimal to integer paise; reject unsupported precision and overflow |
| askingPrice Decimal? | askingPricePaise BigInt? | preserve null; convert exactly to paise |
| dailyRent Decimal? | dailyRentPaise BigInt? | preserve null; convert exactly to paise |
| securityDeposit Decimal | securityDepositPaise BigInt | convert exactly to paise |
| latitude Decimal? | latitudeMicrodegrees Int? | preserve null; define rounding and valid geographic range |
| longitude Decimal? | longitudeMicrodegrees Int? | preserve null; define rounding and valid geographic range |

Do not use floating-point multiplication as the authoritative currency
conversion. Define decimal-string parsing, scale validation, signed integer
bounds, and API serialization tests before migration.

### PropertyImage

| PostgreSQL field | Worker field | Required mapping |
| --- | --- | --- |
| imageUrl String | objectKey String | migrate durable media identity to a private R2 object key |
| publicId String? | (no equivalent) | define legacy cleanup/reconciliation policy; do not silently discard |

R2 object keys must remain private identifiers. Only issue short-lived signed
URLs after the same property visibility/ownership checks used by the API.

## Enum member comparison

The 10 enum types shared by name have identical member names in both schemas.
The 14 canonical enum types listed in the coverage inventory are absent from
the Worker schema and remain blockers for their corresponding domains.

## Required next audit passes

1. Compare every shared model's field attributes, nullability, defaults,
   primary/unique keys, indexes, mapped database names, and relation metadata.
2. Compare migration SQL against generated D1 schema, including FK actions,
   unique-null semantics, check constraints, and timestamp storage.
3. Add conversion tests for every intentional money, coordinate, and media
   mapping, including boundary, null, malformed, and round-trip cases.
4. Add representative repository behavior tests before considering any model
   complete. A Prisma schema that validates or bundles is not evidence of
   application compatibility.
5. Keep all tests local and synthetic. No PostgreSQL production/staging schema,
   D1 instance, R2 bucket, or API traffic was changed by this audit.

## Attribute and index comparison (static)

A second static pass compared Prisma field-attribute text and model-level
attributes for the shared models:

- No attribute-text differences were found on fields whose names and types are
  shared between the two schemas.
- No differing model-level attributes were found except the Property geospatial
  index, which intentionally uses Worker coordinate columns:
  PostgreSQL `@@index([latitude, longitude, isVerified, isAvailable])`;
  Worker `@@index([latitudeMicrodegrees, longitudeMicrodegrees, isVerified, isAvailable])`.
- This does not compare the actual SQL index definitions emitted by Prisma or
  D1, nor does it validate SQLite query plans or index usefulness.
- The PostgreSQL `@db.Decimal(...)` precision annotations are absent by design
  because the Worker schema uses integer paise/microdegree representations;
  these conversions still require boundary and round-trip tests.

## Property validation vs D1 SQL constraints (additional blocker)

Compared the canonical `CreatePropertyDto` validation decorators with
`migrations/0017_create_canonical_property.sql`. The current D1 CHECK
constraints do not fully mirror API validation:

- `price` is constrained to a nonnegative value by the canonical DTO
  (`@Min(0)`), but the D1 `pricePaise` range permits negative values.
- `askingPrice` and enabled `dailyRent` must be strictly positive in the
  canonical DTO (`@IsPositive()`); the D1 integer ranges currently permit
  zero and negative values.
- `area` has a canonical DTO range of 0 through 10,000,000; D1 checks only
  finite numeric representation, not the DTO range.
- Bedrooms and bathrooms are each constrained to 0 through 100 by the DTO;
  the D1 table currently has no corresponding CHECK constraints.
- Balconies are 0 through 100; floor and totalFloors are 0 through 1,000;
  D1 defaults are present but the corresponding range checks are absent.
- `leaseTermMonths` is positive and at most 600 in the DTO; the D1 table
  currently has no matching range check.
- `landArea` is positive and at most 100,000,000 in the DTO; the D1 table
  currently checks only finite numeric representation.
- `siteFrontage` is 0 through 100,000 in the DTO; the D1 table currently
  checks only finite numeric representation.

The monetary storage caps are not arbitrary new D1 limits: they correspond
exactly to the canonical PostgreSQL Decimal precision in
`backend/prisma/schema.prisma`:

- `price Decimal(10,2)`, `dailyRent Decimal(10,2)`, and
  `securityDeposit Decimal(10,2)` map to at most 9,999,999,999 paise
  (INR 99,999,999.99).
- `askingPrice Decimal(12,2)` maps to at most 999,999,999,999 paise
  (INR 9,999,999,999.99).

The DTO has no explicit maximum for these fields, but the canonical PostgreSQL
column precision already imposes one at persistence time. Therefore the
current D1 integer bounds preserve the existing database precision envelope;
they should not be widened merely because the DTO omits `@Max`. Add explicit
boundary and overflow tests and ensure the API rejects values outside the
canonical persistence range with a consistent validation response.

The remaining parity issues are the sign and scale rules: `price` must be
nonnegative; present `askingPrice` and enabled `dailyRent` must be strictly
positive; and all four monetary fields must be converted to paise without
binary floating-point multiplication. The DTO applies
`@IsNumber({ maxDecimalPlaces: 2 })` to `price`, `askingPrice`, and
`dailyRent`, so excess fractional digits are rejected at the API boundary.
`securityDeposit` has no such DTO rule. PostgreSQL `Decimal(10,2)` applies its
numeric scale behavior when persisted, so the D1 adapter must deliberately
match that behavior (including tie cases) instead of imposing a new rejection
rule. Do not invent a nonnegative constraint for securityDeposit: its DTO and
signed PostgreSQL Decimal column currently permit negative values.

The property service's `serializePrisma` helper converts Prisma Decimal values
with `toNumber()`. Endpoints using this helper therefore return JSON numbers;
the Worker must preserve the actual endpoint response shape and test values at
the maximum Decimal boundaries. Do not infer a decimal-string contract solely
from the Prisma Decimal `toJSON` override in `main.ts`.

These are schema-enforcement parity gaps, not proof that arbitrary direct D1
writes are currently exposed. Before any D1 cutover, add matching constraints
and boundary tests, or explicitly document which validations are intentionally
enforced only at a trusted application boundary. Since SQLite cannot add
arbitrary CHECK constraints in place, design a reviewed table-rebuild
migration with data validation and recovery steps rather than editing an
already-applied migration.

## SQLite storage-class parity (additional blocker)

SQLite affinity is not equivalent to PostgreSQL's rigid scalar types. The
current Property migration declares Prisma `Int`/PostgreSQL `INTEGER` fields
using SQLite `INTEGER` affinity and declares booleans using `BOOLEAN`, but
those declarations alone do not reject every REAL value or arbitrary integer
used as a boolean by direct SQL writes. Several current range CHECKs also do
not require integer storage class.

Before any cutover, review and add explicit storage-class checks for:

- All paise columns: `pricePaise`, `askingPricePaise`,
  `dailyRentPaise`, and `securityDepositPaise` must be SQLite integers as
  well as within their canonical Decimal-derived bounds.
- Coordinate columns: `latitudeMicrodegrees` and
  `longitudeMicrodegrees` must be integers as well as within geographic
  bounds.
- Prisma `Int` fields: `leaseTermMonths`, `bedrooms`, `bathrooms`,
  `balconies`, `floor`, `totalFloors`, `displayOrder`, and `viewCount`
  must preserve PostgreSQL/Prisma 32-bit integer semantics. Apply field-specific
  nullability and API ranges separately; do not accidentally make optional
  values required.
- Boolean fields: `priceNegotiable`, `dailyRentEnabled`, `roadAccess`,
  `parking`, `petFriendly`, `isAvailable`, and `isVerified` must accept
  only integer 0 or 1, while preserving nullable `roadAccess`.

Use `typeof(column) = 'integer'` (or the equivalent exact constraint) for
non-null integer values and explicit NULL branches for nullable fields. For
booleans, use a nullable-aware `IN (0,1)` check. Validate actual D1 behavior
with direct SQL inserts of fractional numbers, out-of-range 32-bit integers,
NULLs and boolean values such as 2; Prisma-generated query tests alone do not
prove SQL-level enforcement. This is a static schema observation, not proof
that normal Prisma writes currently accept these invalid values.


## SQLite storage-class parity in User child tables (additional blocker)

A migration-by-migration review of 0013–0015 found that storage-class enforcement needs to be checked beyond Property:

- AppFeedback.rating is Prisma Int / SQLite INTEGER but migration 0013 has no explicit integer-storage-class or signed 32-bit range CHECK. Do not invent a rating business range; preserve the canonical scalar type and separately verify any API validation.
- Boolean CHECKs in UserSettings (pushNotifications, emailNotifications, smsNotifications, darkMode), Notification.isRead, and OtpCode.isUsed restrict values by membership in (0,1) but do not explicitly require SQLite integer storage class. Probe REAL values such as 1.0 as well as text and out-of-domain integers against the actual D1 engine; a strict PostgreSQL Boolean parity check should require integer storage class and 0/1.
- UserDevice, RefreshToken, PasswordResetToken and OtpCode have no numeric scalar fields requiring this particular Int/Boolean review, but their unique constraints, FK actions and nullable metadata still need migration-level parity verification.

The audit scope must therefore include every canonical migration, not just the Property aggregate. Build a field inventory from the canonical Prisma schema and compare each D1 column's SQLite affinity, typeof() behavior, nullability, signed 32-bit range where Prisma Int is used, and Boolean storage semantics. For each candidate CHECK, test the actual D1 migration runner with raw SQL; a membership CHECK alone may accept a REAL value numerically equal to 0 or 1. Do not add arbitrary domain ranges absent canonical DTO/service rules.


## Additional canonical User and Property Boolean gaps

Reviewing migrations 0011 and 0017 alongside the earlier 0013–0015 pass expands the findings:

- User.isActive has CHECK membership in (0,1), but no explicit typeof(value) = 'integer' requirement. Test REAL 0.0/1.0 and nonnumeric storage classes with raw SQL in D1.
- Property.priceNegotiable, dailyRentEnabled, parking, petFriendly, isAvailable and isVerified are declared BOOLEAN without any SQL CHECK. roadAccess is nullable and also has no Boolean-domain CHECK. All must preserve Boolean scalar semantics; roadAccess must continue accepting NULL.
- Property monetary and coordinate integer-backed columns have existing numeric range checks but do not uniformly assert integer storage class. The previously documented typeof() checks remain required.
- AppFeedback.rating requires SQLite integer storage and signed 32-bit bounds, but no unapproved rating business range should be added.

This makes the outstanding scalar parity set explicit across migrations 0011–0019: User.isActive; UserSettings flags; Notification.isRead; OtpCode.isUsed; Property Boolean, Int, BigInt-backed and coordinate fields; PropertyImage.isPrimary/displayOrder; and AppFeedback.rating. Treat this as a probe inventory, not proof that a particular D1 SQLite build accepts each suspect value. Raw SQL experiments in the actual Wrangler local D1 runner are required before designing CHECK changes.


## JSON scalar parity in AdminAuditLog (additional blocker)

A further migration-level comparison of PostgreSQL `AdminAuditLog` and D1
migration `0016_create_admin_audit_log.sql` found a JSON validity gap:

- Canonical PostgreSQL fields `before` and `after` are nullable Prisma
  `Json?` fields backed by PostgreSQL `JSONB`. PostgreSQL rejects malformed
  JSON values at the database boundary.
- The D1 migration declares these columns `JSONB`, but SQLite type affinity
  does not itself validate JSON syntax. There is no `json_valid()` CHECK on
  either nullable column.
- Prisma-generated writes should serialize valid JSON, but direct SQL or an
  alternate repository path could store malformed text unless the D1 schema
  enforces validity.

Before treating AdminAuditLog as scalar-parity complete, probe
`json_valid()` availability and behavior in the actual Wrangler local D1
engine, then verify that a nullable-aware CHECK
(`column IS NULL OR json_valid(column)`) accepts SQL NULL, JSON objects,
arrays, strings, numbers, booleans and JSON null while rejecting malformed
JSON. Preserve the existing nullable semantics and all audit rows. Do not
rewrite or normalize historical JSON during a future rebuild.

This is a static schema finding; it has not yet been verified against the
actual local D1 engine. It does not establish that a live route permits
arbitrary raw SQL writes.


### Runtime probe result (Wrangler local D1, 2026-12-03)

The Worker Prototype workflow now executes the raw-SQL probe against its
disposable local D1 database. Run for commit
`12c9fd2e73b31c9cd710a13a8b8f2882d4bd5bdb` passed and reported:

- SQLite `json_valid()` is available in the Wrangler local D1 runtime.
- An `AdminAuditLog.before` value of `{not-json` was stored as SQLite
  `text` and returned `json_valid(...) = 0`.
- The current table accepted that malformed JSON value, confirming the
  missing database constraint rather than merely suggesting it from type
  affinity.
- The synthetic probe row was deleted; normal Prisma JSON round-trip,
  nullable-field, index/query and `ON DELETE SET NULL` checks also passed.

The current schema therefore has a confirmed JSON validity gap. A future
forward migration/rebuild should add nullable-aware checks for both `before`
and `after`, but only after the rebuild/rollback and existing-row validation
plan is completed. Do not edit applied migration 0016 or normalize existing
audit data in place. This result is from the isolated local Wrangler D1 test
database, not staging or production.


## DateTime default precision and representation (runtime-confirmed D1 finding)

The canonical PostgreSQL Prisma schema uses DateTime fields with PostgreSQL timestamp(3) precision. Canonical D1 migrations 0011–0019 declare corresponding columns as DATETIME; fields with `@default(now())` use SQLite `DEFAULT CURRENT_TIMESTAMP`. The isolated Wrangler local-D1 probe now confirms that a direct SQL INSERT which omits `createdAt` receives a second-resolution value from the database default. In the successful probe, both `CURRENT_TIMESTAMP` and the raw stored default were `2026-12-03 15:47:38`, while `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')` returned `2026-12-03T15:47:38.248Z`. Thus the D1 SQL runtime provides a millisecond UTC clock function, but the existing database default does not use it.

A separate local-D1 probe confirms that explicitly supplied ISO timestamps retain millisecond precision through Prisma and raw D1 round trips (`2027-01-01T00:00:00.123Z` and `2027-01-01T00:00:00.123+00:00` respectively), and that expiry comparisons distinguish the millisecond boundary. These are separate behaviors: they do not prove that Prisma's `@default(now())` path uses the database default, because Prisma may generate the value client-side. The direct-SQL insert above isolates the database default itself.

This is an observable parity risk for rows created by writers that rely on the SQL default: multiple records created within one second can receive identical D1 timestamps even where PostgreSQL timestamp(3) can retain millisecond differences. It can affect ordering/pagination when timestamps are the only sort key, audit chronology, and acceptance evidence ordering. The D1 SQL interface does not expose `sqlite_version()` (the function is rejected as unauthorized), so the exact engine version could not be recorded through this Worker probe. The successful run records the actual Wrangler/D1 behavior rather than inferring it from a SQLite version.

Before choosing a remedy, compare application query contracts and prove every writer's timestamp behavior. A possible D1-compatible default is a millisecond UTC timestamp generated by the trusted application layer, but this changes reliance on database defaults and must not be applied without proving every writer supplies a value. The current probes do not establish lexical ordering across UTC day boundaries or full PostgreSQL/D1 parity for every DateTime field. Do not change existing migrations or rewrite stored timestamps as part of this audit.
