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
| price / pricePaise | >= 0; no DTO maximum | permits negative; storage cap | nonnegative CHECK; resolve supported maximum with API contract |
| askingPrice / askingPricePaise | strictly positive when present; no DTO maximum | permits zero/negative; storage cap | NULL or strictly positive; resolve supported maximum |
| dailyRent / dailyRentPaise | strictly positive when dailyRentEnabled | permits zero/negative; storage cap | enabled requires positive amount; disabled/null semantics must match canonical service behavior |
| area | 0..10,000,000 | finite numeric only | enforce inclusive API range |
| bedrooms, bathrooms | 0..100 | no range CHECK | enforce inclusive API range |
| balconies | 0..100 | no range CHECK | enforce inclusive API range |
| floor, totalFloors | 0..1,000 | no range CHECK | enforce inclusive API range |
| leaseTermMonths | positive and <= 600 when present | no range CHECK | NULL or 1..600 |
| landArea | positive and <= 100,000,000 when present | finite numeric only | NULL or >0 and <= API maximum |
| siteFrontage | 0..100,000 when present | finite numeric only | NULL or inclusive API range |
| securityDeposit | no DTO min/max | signed storage cap | do not add a stricter min/max until canonical product/API policy is decided |

Important unresolved monetary contract:
- D1 stores integer paise, with current caps of 9,999,999,999 paise for
  price, daily rent and security deposit, and 999,999,999,999 paise for asking
  price.
- The canonical DTO does not impose corresponding maximums. These D1 caps
  therefore must not silently become undocumented API behavior.
- Confirm supported INR maximums and whether API responses remain JSON numbers
  or move to a lossless decimal-string contract. Flutter serialization and
  JavaScript safe-integer behavior must be included in that decision.
- Conversion must parse decimal INR input exactly, reject more than two
  fractional digits, reject overflow before writing, preserve nullable values,
  and serialize without floating-point loss. Do not multiply binary floating
  point values by 100 as the authoritative conversion.
- The DTO currently has no nonnegative minimum for securityDeposit. Do not
  silently invent one as part of the parity migration.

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
