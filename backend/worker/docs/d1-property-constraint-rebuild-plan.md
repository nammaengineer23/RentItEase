# D1 Property constraint parity and rebuild plan

**Status: design checklist only — no table-rebuild migration is authorized or implemented.**

This plan follows the static comparison of the canonical NestJS `CreatePropertyDto`,
the Worker Prisma `Property` model, and D1 migrations `0017`–`0019`.
The existing migrations are treated as immutable once applied. Any future
constraint correction must be a new, separately reviewed migration.

## Current dependency graph

The current canonical D1 Property table has these known dependents:

| Dependent table | FK to Property | Delete/update action | Additional data to preserve |
| --- | --- | --- | --- |
| `PropertyAmenity` | `propertyId -> Property.id` | ON DELETE CASCADE / ON UPDATE CASCADE | Both propertyId and amenityId; composite primary key; Amenity rows are shared and must not be deleted during a Property rebuild |
| `PropertyTermsAcceptance` | `propertyId -> Property.id` | ON DELETE CASCADE / ON UPDATE CASCADE | Every acceptance id, ownerId, termsVersion and acceptedAt; acceptance history is append-only evidence |
| `PropertyImage` | `propertyId -> Property.id` | ON DELETE CASCADE / ON UPDATE CASCADE | Every image id, private R2 objectKey, isPrimary, displayOrder, createdAt and section; object keys must not be rewritten or exposed |

Property also references User through ownerId with ON DELETE CASCADE / ON UPDATE
CASCADE. A rebuild must preserve the owner relationship and must not mutate User
or any unrelated user data.

These dependencies are established by migrations `0017`, `0018` and `0019`.
The Worker Prisma model also represents the same relations. This inventory is
not a substitute for introspecting the actual D1 database's foreign-key list.

## Validation parity decisions still required

The current DTO enforces the following ranges, but migration `0017` does not
mirror all of them with SQL CHECK constraints:

| Field / API field | Canonical API validation | Current D1 constraint | Proposed parity direction |
| --- | --- | --- | --- |
| price / pricePaise | >= 0; PostgreSQL Decimal(10,2) maximum INR 99,999,999.99 | permits negative; matching precision cap | nonnegative CHECK; preserve Decimal(10,2) upper bound |
| askingPrice / askingPricePaise | strictly positive when present; PostgreSQL Decimal(12,2) maximum INR 9,999,999,999.99 | permits zero/negative; matching precision cap | NULL or strictly positive; preserve Decimal(12,2) upper bound |
| dailyRent / dailyRentPaise | strictly positive when dailyRentEnabled; PostgreSQL Decimal(10,2) maximum INR 99,999,999.99 | permits zero/negative; matching precision cap | enabled requires positive amount; preserve Decimal(10,2) upper bound and canonical null semantics |
| area | 0..10,000,000 | finite numeric only | enforce inclusive API range |
| bedrooms, bathrooms | 0..100 | no range CHECK | enforce inclusive API range |
| balconies | 0..100 | no range CHECK | enforce inclusive API range |
| floor, totalFloors | 0..1,000 | no range CHECK | enforce inclusive API range |
| leaseTermMonths | positive and <= 600 when present | no range CHECK | NULL or 1..600 |
| landArea | positive and <= 100,000,000 when present | finite numeric only | NULL or >0 and <= API maximum |
| siteFrontage | 0..100,000 when present | finite numeric only | NULL or inclusive API range |
| securityDeposit | no DTO min/max; PostgreSQL Decimal(10,2) maximum INR 99,999,999.99 | signed precision cap | preserve signed Decimal(10,2) range; do not invent a sign rule |

Monetary precision contract:
- The D1 caps correspond exactly to the canonical PostgreSQL Decimal columns:
  Decimal(10,2) for price, daily rent and security deposit; Decimal(12,2) for
  asking price. They preserve existing database precision and should not be
  widened just because DTO decorators omit explicit maximums.
- The resulting maximums are INR 99,999,999.99 for Decimal(10,2) and
  INR 9,999,999,999.99 for Decimal(12,2).
- The existing API serializer converts Prisma Decimal values to JavaScript
  numbers via `Decimal.toNumber()`. The D1 adapter must preserve the same
  outward JSON-number contract unless a separately reviewed API version
  changes it. Add explicit Flutter/JavaScript boundary and round-trip tests.
- Conversion must parse decimal INR input exactly, reject overflow before
  writing, preserve nullable values, and convert to integer paise without
  binary floating-point multiplication.
- `price`, `askingPrice`, and `dailyRent` have DTO
  `@IsNumber({ maxDecimalPlaces: 2 })` validation and must reject excess
  fractional digits at the API boundary. `securityDeposit` has no such DTO
  rule; PostgreSQL `Decimal(10,2)` applies its numeric scale behavior when
  persisted. Match that behavior deliberately, including tie cases and
  negative values, using canonical PostgreSQL fixtures.
- `serializePrisma` converts Prisma Decimal values to JavaScript numbers.
  Verify the exact response shape of each property endpoint and preserve it in
  Worker output. Add maximum-value tests for JavaScript and Flutter decoding.

## Dependent-table scalar parity findings

The rebuild must also correct or explicitly account for constraints on dependent
rows; preserving their bytes alone is not enough to establish PostgreSQL scalar
parity:

- `PropertyImage.isPrimary` is Prisma Boolean but migration `0019` declares
  SQLite BOOLEAN without a CHECK restricting stored values to integer 0 or 1.
- `PropertyImage.displayOrder` is Prisma Int but migration `0019` declares
  INTEGER without an explicit SQLite integer-storage-class or signed 32-bit
  range check. Its current DTO/repository ordering policy must be checked
  before adding a nonnegative business rule; do not infer one from the name.
- `PropertyImage.section` has a CHECK matching the current enum members, and
  `objectKey` has a UNIQUE constraint. Preserve both during any rebuild.
- `PropertyTermsAcceptance` has no Boolean or Int fields; preserve its
  append-only IDs, version strings, and timestamps exactly.
- `PropertyAmenity` has a composite primary key and two cascading FKs; preserve
  both keys and do not apply a delete cascade to shared Amenity records merely
  to rebuild Property.

For the parent table, SQLite INTEGER affinity also does not guarantee that
Prisma Int fields are stored as integers or fit signed 32-bit bounds. The
existing Property checklist covers those columns, including nullable
leaseTermMonths and coordinate columns. API validation of numeric values does
not by itself establish integer-ness; Prisma Int persistence is an additional
boundary. Raw SQL probes must verify the actual D1 storage class and bounds.

Before adding a CHECK to `PropertyImage.displayOrder`, compare its canonical
PostgreSQL column and every writer's accepted range. The current API DTO does
not define this field, so a nonnegative restriction would be a new domain rule
unless confirmed elsewhere.

### Canonical PropertyImage writer behavior (source inspection)

The existing NestJS image reorder DTO validates `displayOrder` with
`@IsNumber()` only; it does not declare `@IsInt()`, `@Min()`, or
`@Max()`. The reorder service passes that number directly to the Prisma
`PropertyImage.update` call. The upload path assigns sequential values from the
current image count. Therefore:

- Do not add a nonnegative or product-specific maximum to D1 without first
  deciding whether to tighten the existing API contract.
- Test fractional and signed-32-bit boundary values against the canonical
  PostgreSQL/Prisma path to establish the actual accepted/rejected behavior.
  The underlying PostgreSQL column is Prisma `Int` / SQL `INTEGER`, so D1
  must not silently retain REAL values or values outside signed 32-bit range.
- A matching D1 constraint should enforce the scalar storage contract
  (integer storage class and signed 32-bit bounds) without inventing a new
  ordering policy. Preserve the nullable semantics only where the schema says
  nullable; `displayOrder` is required and defaults to zero.

The upload service accepts an `isPrimary` boolean and persists it to the
Prisma Boolean field. The Worker migration must retain Boolean semantics at
its database boundary too: only integer 0/1 values, not arbitrary integer or
REAL values, even if normal API/Prisma writes already validate the type.

## Required SQLite/D1 behavior experiments before implementation

Run all experiments against disposable local D1 databases and synthetic rows;
do not use a staging or production database.

1. Record the exact Wrangler/D1 SQLite engine version and migration behavior.
2. Create a miniature parent/child graph with the same FK actions as Property,
   PropertyAmenity, PropertyTermsAcceptance and PropertyImage.
3. Test the chosen rebuild algorithm with foreign-key enforcement enabled.
   In particular, determine whether the proposed rename/drop/recreate sequence
   rewrites dependent FK targets or triggers cascades while the parent table is
   replaced.
4. Test `PRAGMA foreign_keys` and `PRAGMA foreign_key_check` in the actual
   local D1 migration execution context. Do not assume a PRAGMA setting can be
   changed inside a transaction or that D1 migration batches behave like a
   desktop SQLite connection.
5. Test failure at every migration stage, including constraint violation,
   duplicate key, missing parent and injected statement failure. Verify whether
   D1 applies the migration atomically and how Wrangler records migration state.
6. Prove the selected rollback/recovery procedure from a fresh disposable DB.
   If a down migration is not supported, document forward-recovery and backup
   requirements explicitly.

Do not infer D1 behavior solely from SQLite documentation or from Prisma
schema validation. The local D1 engine and Wrangler migration runner are the
acceptance target.

## Future migration execution checklist

Only after the experiments and product/API decisions above are complete:

1. Freeze the intended new CHECK constraints and matching API DTO validation.
2. Add boundary tests for every lower/upper bound, NULL, omitted optional
   fields, malformed numeric values, fractional values, and BigInt overflow.
   Include SQLite storage-class probes: fractional values in INTEGER-affinity
   columns, booleans outside 0/1, nullable booleans, and values outside signed
   32-bit Prisma Int range. Assert raw SQL rejection, not only Prisma-client
   validation.
3. Take a consistent pre-migration backup/export and record row counts and
   stable identifiers for Property and all three dependent tables.
4. Validate every existing Property row against the proposed constraints.
   Report invalid rows with identifiers and field names; do not silently clamp,
   round, delete or rewrite user data.
5. Use a rebuild algorithm proven by the local D1 experiments. Preserve every
   Property column, primary key, unique constraint, default, index, FK action,
   and dependent row. Do not drop and recreate dependents unless the tested
   algorithm requires it and the data-copy/verification is explicit.
6. Preserve PropertyAmenity composite keys and shared Amenity rows.
7. Preserve all PropertyTermsAcceptance evidence exactly; do not collapse
   repeated acceptances or rewrite timestamps/terms versions.
8. Preserve PropertyImage object keys exactly. A schema-only rebuild must not
   delete, rename, copy or expose R2 objects.
9. Recreate and verify all Property indexes, including the geospatial index
   over microdegree columns.
10. Run row-count, primary-key, uniqueness, FK and `foreign_key_check`
    comparisons. Compare canonical row values before and after the rebuild.
11. Run all property, amenity, terms-acceptance and image repository probes
    against the rebuilt local D1 database.
12. Run Worker dependency audits, Prisma validation/generation, Worker bundle,
    backend CI and Flutter Fast Check. Then obtain explicit review before any
    staging D1 experiment.

## Explicit non-goals

- No edits to migration `0017` or any already-applied migration.
- No automatic migration of the canonical PostgreSQL database.
- No staging or production D1 provisioning, migration, data import, R2 access,
  API routing change, deployment or cutover.
- No property-row cleanup or monetary rounding.
- No deletion of PropertyImage R2 objects.
- No assertion that Worker schema parity or this plan makes the Worker backend
  production-ready.

## Current evidence and limitations

- `0017` creates Property and PropertyAmenity, including the owner FK and
  Property indexes.
- `0018` creates PropertyTermsAcceptance with cascading Property and User
  references and history indexes.
- `0019` creates PropertyImage with a cascading Property reference, unique
  private objectKey and property/display-order index.
- The current Worker prototype CI exercises property BigInt/coordinate
  round-trips, enum/check behavior, indexes, owner/amenity cascade behavior,
  terms acceptance history and PropertyImage metadata. It does not yet prove
  safe parent-table rebuild behavior or dependent-table survival during rebuild.

This document is a migration design gate, not evidence that a rebuild has been
executed or that a live D1 database has been modified.


## Empirical local D1 parent-rename result (2026-12-03)

The Wrangler 4.169.1 local-D1 Worker CI probe
`d1-foreign-key-parent-rebuild-semantics` completed successfully with
`PRAGMA foreign_keys = 1`:

- One synthetic parent and one synthetic child were created with
  `ON DELETE CASCADE ON UPDATE CASCADE`; the child initially existed.
- Renaming the parent to a backup name rewrote the child's FK target to that
  backup table. `PRAGMA foreign_key_list(child)` reported the backup name
  and retained the CASCADE delete action.
- A replacement parent was created and populated with the same parent ID.
- Dropping the renamed backup parent deleted the child row through the
  rewritten FK cascade, even though the replacement parent row remained.
- The probe's `finally` block drops all four uniquely named synthetic tables.

CI observed:
`childRowsBeforeRename=1`,
`renameRewritesChildForeignKeyToBackup=true`,
`childRowsAfterDroppingBackupParent=0`,
`replacementParentPreserved=true`, and
`renameThenDropBackupCausesCascadeLoss=true`.

This is direct evidence that the naïve sequence “rename old parent to backup,
create replacement under original name, drop backup” is unsafe when child
tables reference the parent and FK enforcement is enabled. It must not be used
for Property. The experiment does not prove that every possible rebuild
sequence is unsafe, nor does it establish D1 migration-runner atomicity.

### Candidate algorithm for the next disposable experiment (not yet validated)

Test a shadow dependency-graph rebuild rather than renaming the old parent
first: create a replacement parent under a temporary name; create replacement
children referencing that temporary parent; copy and compare all parent and
child rows; drop the original child tables first so no child references the
old parent; drop the original parent; rename the replacement parent to its
canonical name; then rename replacement children to canonical names and
inspect every FK target/action with `PRAGMA foreign_key_list`. Include the
Property-to-User FK and the PropertyAmenity-to-Amenity FK so external/shared
parents are not accidentally rebuilt or removed.

This is only a hypothesis. It must be tested for SQLite FK rewrite behavior,
D1 batch semantics, unique/index preservation, and injected failures before
any migration file is authored. A test must compare every synthetic row and
run `PRAGMA foreign_key_check` after the operation. The production Property
tables and migrations remain untouched.


## Empirical local D1 shadow-graph and batch-rollback results (2026-12-04)

The Wrangler 4.169.1 local-D1 Worker CI probe
`d1-foreign-key-shadow-graph-rebuild` successfully exercised the candidate
sequence against uniquely named synthetic tables with
`PRAGMA foreign_keys = 1`:

- Built a replacement parent and two replacement children while the original
  graph remained intact.
- Preserved a parent-to-external FK and a child-to-external/shared-parent FK.
- Copied and checked all synthetic parent and child rows.
- Dropped original child tables before the original parent.
- Renamed the replacement parent and children to their canonical names.
- Verified the final FK targets and CASCADE actions with
  `PRAGMA foreign_key_list`.
- Verified `PRAGMA foreign_key_check` returned no violations and the shared
  external parent row remained present.

The follow-on probe
`d1-foreign-key-shadow-rebuild-batch-rollback` injected a deliberate duplicate
primary-key insert failure inside one D1 `batch()` after each of these six
destructive stages: drop child A, drop child B, drop old parent, rename new
parent, rename child A, and rename child B. In all six cases, D1 rejected the
batch, restored the original parent and both child rows, restored the original
child-to-parent FK targets, and left `PRAGMA foreign_key_check` clean.

The Worker Prototype CI run on commit
`87d4e985a3392aaa475c2a54b8e53967ab66e746` passed the six-stage assertions.
Backend CI, Flutter Fast Check and CI/CD Configuration Audit also passed on
that commit. All test tables were synthetic; the probe's cleanup drops them.
No Property tables, D1 remote databases, migrations, R2 objects or application
data were touched.

**Evidence-supported conclusion:** for the tested local Wrangler/D1 runtime,
the candidate shadow dependency-graph rebuild sequence can preserve the
synthetic graph, and the tested D1 batch rolls back the tested DDL operations
when a later statement fails. This is materially stronger evidence than the
earlier rename/drop probe, but it is not a production migration guarantee.

**Remaining limitations before authoring a Property migration:**

- The fixture is deliberately small. It does not yet reproduce every Property
  column, constraint, index, trigger, dependent row volume or actual schema
  introspection result.
- It does not test a Wrangler SQL migration file's own execution/recording
  behavior, interruption outside a single `batch()`, worker/process crash,
  timeout, concurrent application writes, backup restoration or recovery after
  an ambiguous client/network failure.
- It does not establish safe D1 deployment/remote behavior or prove parity with
  every D1 runtime version.
- A future migration still needs full schema inventory, row-count and
  row-value comparisons, index/unique checks, FK checks, backup/export and
  concurrency/write-freeze strategy, plus a disposable end-to-end migration
  runner test.

Do not treat this experiment as authorization to author or apply the actual
Property rebuild migration. Keep the existing migration design gate in force.


### Empirical Wrangler migration-runner failure/retry result (2026-12-04)

The Worker Prototype CI also runs an isolated Wrangler 4.169.1 migration-runner
experiment using a temporary config, temporary migrations directory and a
separate local D1 persistence directory. It does not use the Worker prototype
database or any remote D1 database.

The experiment applies a successful synthetic parent/child migration, then
attempts a second migration that creates a table and deliberately violates a
primary key. CI verifies that the failing migration is not recorded in
`d1_migrations`, the earlier parent/child data remains, and the table created
by the failed migration is absent. It then replaces the deliberately failing
fixture with a corrected migration, retries it, applies migrations a second
time, and verifies the retry row exists, both migrations are recorded, the
second apply reports no migrations to apply, and `PRAGMA foreign_key_check`
is clean.

The Worker Prototype workflow completed successfully on
`87d4e985a3392aaa475c2a54b8e53967ab66e746`, including this migration-runner
step. This supports the tested local Wrangler migration-runner behavior:
failed migration DDL/data changes were rolled back, the failed migration was
not marked applied, a corrected migration could be retried, and a subsequent
apply was a no-op.

This remains a bounded local experiment. It does not simulate process
termination, runner crash between SQL completion and history recording,
network ambiguity, remote D1 behavior, concurrent writes, or restoration from
backup. It also does not make a real Property migration safe by itself.


### Property-shaped dependency graph probe result (2026-12-04)

The Worker Prototype CI passed the synthetic
`d1-property-shaped-shadow-dependency-graph-rebuild` probe on commit
`156d6a03f7a9333f63b6f2aa98728d1065bb3639`. The fixture represents the
dependency patterns relevant to Property migration design; it is intentionally
not a generated copy of the complete current Prisma schema.

The fixture included:
- A Property-like parent row with owner FK to an external/shared User table,
  numeric price, transaction type CHECK, availability, timestamps and a
  coordinate value.
- A Property/Amenity join table with composite primary key and CASCADE FKs to
  both Property and shared Amenity.
- Two terms-acceptance history rows for distinct terms versions and timestamps,
  with Property and User FKs.
- Two image metadata rows containing private R2-style object keys, primary
  flags, display order and section CHECK values.
- Three indexes across the Property, acceptance and image tables.

The probe copied the graph into replacement tables, added a nullable schema
marker to the replacement Property table, removed dependent originals before
the old Property parent, swapped the replacement tables into canonical names,
and verified row values, amenity linkage, both acceptance records, both
private object keys, all three indexes, shared User/Amenity parent rows, FK
targets and CASCADE actions. `PRAGMA foreign_key_check` returned no violations.
CI captured the result as `verified: true`.

This validates a representative dependency pattern and the mechanics of the
tested local D1 rebuild. It does **not** claim parity with the actual current
RentItEase Prisma Property schema: the fixture is hand-authored, has only one
row per graph edge except the two history/image rows, and does not include every
real Property relation, enum, unique constraint, trigger, index, or production
data distribution. Before a real migration design can be approved, the
candidate schema must be generated from and reconciled against the exact Prisma
schema/migration history, including all dependent models and relation actions.


## Current Prisma Property dependency inventory (2026-12-04)

Reviewed `backend/prisma/schema.prisma` at source blob
`64b99d38c73684e25ecc46740217da08878d8c33`. This is a source-level
dependency inventory, not a live D1 schema inspection.

### Property's direct relation fields

| Prisma model | Property relation | Other important dependencies / notes |
|---|---|---|
| PropertyAmenity | `propertyId -> Property.id`, CASCADE | `amenityId -> Amenity.id`, CASCADE; composite key |
| PropertyImage | `propertyId -> Property.id`, CASCADE | imageUrl, optional publicId, primary/order/section metadata |
| PropertyTermsAcceptance | `propertyId -> Property.id`, CASCADE | `ownerId -> User.id`, CASCADE; version + acceptedAt history |
| SocialMarketingConsent | `propertyId -> Property.id`, CASCADE | unique propertyId; ownerId -> User; child posts |
| SocialMediaPost | `propertyId -> Property.id`, CASCADE | optional consentId -> SocialMarketingConsent; child analytics snapshots |
| Favorite | `propertyId -> Property.id`, CASCADE | userId -> User, CASCADE |
| Review | `propertyId -> Property.id`, CASCADE | userId -> User, CASCADE |
| PropertyVisit | `propertyId -> Property.id`, CASCADE | tenantId -> User; optional Booking points back to visit |
| Booking | `propertyId -> Property.id`, CASCADE | tenantId -> User; visitId -> PropertyVisit (unique); child Lease and Payment |
| PremiumListing | `propertyId -> Property.id`, CASCADE | userId -> User; optional Membership and MembershipPlan links |
| Lease | `propertyId -> Property.id`, CASCADE | bookingId -> Booking (unique); tenantId -> User |
| Conversation | `propertyId -> Property.id`, CASCADE | ownerId and tenantId -> User; child Message |
| PropertyEnquiry | `propertyId -> Property.id`, CASCADE | senderId -> User, CASCADE |

### Transitive dependants to include in a complete rebuild graph

- `Booking` -> `Payment` and `Lease`; `Payment` -> `Invoice`; `Lease`
  also references `Booking`.
- `PropertyVisit` is referenced by `Booking.visitId` (unique), so the
  PropertyVisit/Booking edge is not a simple one-way leaf.
- `Conversation` -> `Message`.
- `SocialMarketingConsent` -> `SocialMediaPost` -> `SocialAnalyticsSnapshot`.
- `NotificationOutbox` has a relation to `Notification`, and its deliveries
  reference both outbox events and UserDevice; these are not direct Property
  children but may be affected by wider rebuild boundaries.
- Shared parent tables include `User`, `Amenity`, `Membership`,
  `MembershipPlan`, and other referenced entities. They must not be dropped
  as part of a Property-only graph rebuild.

### Important mismatch with the current synthetic probe

The current Property-shaped probe covers Property, PropertyAmenity,
PropertyTermsAcceptance, PropertyImage, and shared User/Amenity parents. It
does not cover the other direct Property dependants listed above, their
transitive children, the PropertyVisit/Booking relation cycle, or all
constraints/indexes/defaults/enum mappings in Prisma. Therefore it is not
sufficient evidence to execute a real Property table rebuild.

Before any migration is authored, generate a machine-readable dependency
manifest from the exact Prisma schema and migration history. Reconcile it
against the actual target D1 `sqlite_master`, `PRAGMA table_info`,
`PRAGMA foreign_key_list`, `PRAGMA index_list` and index SQL; then extend
the synthetic test to the complete connected dependency graph, including
cycles and transitive children. Preserve every row, unique constraint,
composite key, index, CHECK/default, FK target and referential action.


### Current Worker D1 migration inventory versus Prisma schema

A separate inspection of the committed Worker migrations shows that the current
prototype D1 schema has a much smaller Property dependency graph than the
complete Prisma model graph above:

- `0017_create_canonical_property.sql` creates `Property` and
  `PropertyAmenity`; Property references `User`, and PropertyAmenity
  references both Property and Amenity.
- `0018_create_property_terms_acceptance.sql` creates
  `PropertyTermsAcceptance`, referencing Property and User.
- `0019_create_property_image.sql` creates `PropertyImage`, referencing
  Property and storing a unique private `objectKey`.
- No Worker migration in the current `backend/worker/migrations` directory
  creates the other direct Property dependants from the full Prisma schema
  (Booking, PropertyVisit, Lease, Conversation, Favorite, Review,
  PremiumListing, social publishing records, PropertyEnquiry, etc.).

Thus, for the **currently migrated Worker D1 prototype**, the direct Property
child set is PropertyAmenity, PropertyTermsAcceptance and PropertyImage.
The wider Prisma graph is a future parity/dependency concern, not evidence that
those tables currently exist in this D1 migration history. Before any rebuild,
inspect the actual target database catalog rather than assuming either schema
is the live target.

There are also intentional representation differences that must be resolved
by the schema-parity plan, not by a blind table copy: Prisma uses Decimal
currency fields while Worker D1 stores integer paise; Prisma PropertyImage
uses `imageUrl`/optional `publicId` while Worker D1 uses private `objectKey`;
and coordinates are Prisma Decimal values but Worker D1 integer
microdegrees. The migration design must preserve these explicit conversions
and private-media semantics.
