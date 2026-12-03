# D1 authentication schema requirements — password reset

**Status:** design specification only. The Worker Prisma schema and SQL migrations remain compatibility/probe fixtures; this document does not introduce production-shaped application tables.

## Scope and separation

The current backend/worker/prisma/schema.prisma contains minimal compatibility models and AuthPort*Probe fixtures. The matching 0010_create_production_shaped_auth_probes.sql migration creates isolated tables with the AuthPort*Probe names. These are test fixtures, not the final D1 application schema.

The PostgreSQL schema at backend/prisma/schema.prisma remains authoritative for production. Do not edit its models or migrations as part of this D1 prototype. When the D1 application schema is approved, it must live only under backend/worker/ and use its own Wrangler migration history.

## Required logical models

The password-reset use case needs these three logical records. The final D1 schema may include additional columns and relations required by other Worker features, but must not omit these fields.

### User

| Field | Required D1 representation | Compatibility notes |
|---|---|---|
| id | TEXT primary key | Preserve the existing user ID exactly; do not regenerate IDs during migration |
| fullName | TEXT NOT NULL | Used in reset email |
| email | TEXT NOT NULL UNIQUE | Preserve exact stored value; service lookup continues trim + lowercase normalization |
| passwordHash | TEXT NOT NULL | Existing bcrypt hash; do not re-hash during data import |
| isActive | BOOLEAN NOT NULL DEFAULT 1 | Present in PostgreSQL; eligibility behavior remains unresolved |
| deletedAt | DATETIME NULL | Present in PostgreSQL; do not silently apply it as an eligibility rule |
| createdAt | DATETIME NOT NULL | Preserve source timestamp |
| updatedAt | DATETIME NOT NULL | Update when password changes |
| firebaseUid, phone, role, owner-request fields, photoUrl | Preserve nullable/default semantics | These are existing user fields; a full User model must not drop them |

A Worker-wide User model must eventually include the full field and relation surface required by all migrated features. Do not introduce a password-reset-only User table as the final application model.

### PasswordResetToken

| Field | Required D1 representation | Compatibility notes |
|---|---|---|
| id | TEXT primary key | Preserve existing IDs where importing records |
| token | TEXT NOT NULL UNIQUE | Stores only lowercase SHA-256 hex digest, never raw reset token |
| userId | TEXT NOT NULL foreign key to User(id) | ON DELETE CASCADE |
| expiresAt | DATETIME NOT NULL | UTC, millisecond precision |
| createdAt | DATETIME NOT NULL | Preserve source timestamp |

Indexes:
- Unique index/constraint on token.
- Index on userId.

Current NestJS issues one active token per user by deleting all prior tokens before creating a replacement. The D1 repository should preserve that application invariant with one atomic batch. Do not add a unique constraint on userId without a separate compatibility review: historical data may contain multiple rows and the current PostgreSQL schema does not declare that constraint.

### RefreshToken

| Field | Required D1 representation | Compatibility notes |
|---|---|---|
| id | TEXT primary key | Preserve IDs |
| expiresAt | DATETIME NOT NULL | Preserve source timestamp |
| userId | TEXT NOT NULL foreign key to User(id) | ON DELETE CASCADE |
| createdAt | DATETIME NOT NULL | Preserve source timestamp |
| hashedToken | TEXT NOT NULL | Existing stored refresh-token digest |
| browser, deviceId, deviceName, ipAddress, lastUsedAt, platform | nullable TEXT/DATETIME | Preserve nullable semantics |

Index:
- Index on userId.

Password reset revokes all refresh-token rows for the affected user, not only unexpired tokens. Preserve this behavior unless a separate auth policy change is approved.

## Referential integrity and SQLite/D1 settings

- Enable and verify foreign-key enforcement for D1 connections/migrations.
- Preserve ON DELETE CASCADE from both token tables to User.
- Do not use SQLite REPLACE as an upsert substitute; it can delete and recreate rows and trigger cascading side effects.
- Use explicit INSERT/DELETE statements in a D1 batch for reset-token replacement.
- Never disable foreign keys to make a migration pass.
- Verify the generated Prisma migration SQL matches the checked-in Wrangler SQL migration; review defaults, unique constraints, indexes, and FK actions.

## Timestamp contract

- Store UTC timestamps in one canonical representation throughout the Worker.
- Preserve millisecond precision from PostgreSQL DateTime values.
- Use the same serialization helper for writes and comparison parameters.
- Expiry is strict: expiresAt > now; equality is expired.
- Test round-trip through Prisma D1 adapter and raw D1 SQL. Do not mix timestamp text representations in lexicographic comparisons.

## Email and token issuance

The D1 schema does not store the raw reset token or reset URL. The application creates a 32-byte cryptographically random token, encodes it as 64 lowercase hex characters, stores only its SHA-256 hex digest, and sends the raw token in the email after persistence.

Unknown accounts and accounts without a password hash must continue receiving the same generic public response, without creating a reset token or sending email. A mail delivery failure currently occurs after token persistence and leaves the new token valid; preserve that behavior unless the email/outbox architecture is separately changed.

## Account eligibility decision required

The existing PostgreSQL reset implementation does not explicitly filter inactive or soft-deleted users. The probe's stricter isActive = 1 AND deletedAt IS NULL predicate is not approved as production behavior.

Before a production D1 adapter is implemented, explicitly choose:
- compatibility: a valid reset token can be used regardless of these fields, matching the current NestJS service; or
- hardened policy: reject inactive and/or soft-deleted users, with the same behavior implemented and tested in PostgreSQL first.

The schema must preserve both fields either way. A schema migration must not encode the unresolved product policy.

## D1 application schema acceptance checklist

1. Keep the existing AuthPort*Probe models and migrations isolated as tests; do not rename them into application models.
2. Build a complete Worker application schema in a dedicated schema/migration revision after the overall D1 data model is reviewed.
3. Preserve User, PasswordResetToken, and RefreshToken scalar fields, IDs, unique constraints, indexes, defaults, and FK cascade behavior.
4. Verify FK enforcement and delete cascade with direct D1 tests.
5. Verify one-token-per-user issuance as a repository invariant, not an unreviewed new database constraint.
6. Verify token replacement rollback when insertion fails.
7. Verify reset batch rollback when any later statement fails.
8. Verify refresh-token revocation removes every row for that user.
9. Verify token digest-only storage, expiry boundary, UTC timestamp precision, and account eligibility policy.
10. Keep all D1 SQL and Prisma schema changes under backend/worker/; do not change PostgreSQL production migrations or execute remote D1 provisioning/deployments as part of this design step.

## Evidence boundary

The current AuthPort*Probe models and migration are structurally similar to the three PostgreSQL models for the fields used in the reset flow. Their successful tests establish only the behavior of isolated fixture tables. They do not prove the final D1 application schema, imported-data compatibility, production repository behavior, or end-to-end API compatibility.