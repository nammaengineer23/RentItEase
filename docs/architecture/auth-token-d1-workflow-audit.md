# Authentication token models: D1 compatibility and workflow audit

**Source files reviewed**
- `backend/prisma/schema.prisma`: `RefreshToken`, `PasswordResetToken`, `User`
- `backend/src/modules/auth/auth.service.ts`: login token persistence, refresh rotation, forgot-password, reset-password

This is a design audit only. No authentication code, schema, token data, secrets, production database, or deployment was changed.

## 1. Model inventory

### RefreshToken

| Field | PostgreSQL Prisma definition | D1 considerations |
|---|---|---|
| id | String, UUID default | Generate UUID in application or verify Prisma UUID default in isolated D1 probe |
| expiresAt | DateTime | Store/compare normalized UTC timestamps consistently |
| userId | String, FK to User | Requires User table and cascade semantics |
| createdAt | DateTime, now default | Verify default and timestamp representation |
| hashedToken | String | bcrypt hash; not indexed or unique in current schema |
| browser | String? | Nullable text |
| deviceId | String? | Nullable text |
| deviceName | String? | Nullable text |
| ipAddress | String? | Nullable text; sensitive operational metadata |
| lastUsedAt | DateTime? | Nullable timestamp |
| platform | String? | Nullable text |

Current index: `userId`.

### PasswordResetToken

| Field | PostgreSQL Prisma definition | D1 considerations |
|---|---|---|
| id | String, cuid default | Verify generated identifier in isolated D1 probe |
| token | String, unique | Unique constraint must be preserved |
| userId | String, FK to User | Requires User table and cascade semantics |
| expiresAt | DateTime | UTC expiry comparisons must be consistent |
| createdAt | DateTime, now default | Verify timestamp default |

Current index: `userId`; unique constraint: `token`.

Both models cascade-delete when their parent User is deleted. The Worker prototype does not yet contain these complete models or their real User relation.

## 2. Observed runtime workflows

### Refresh-token issue

Login/registration/Firebase login call `saveRefreshToken`, which bcrypt-hashes the refresh token and inserts a row with a seven-day expiry. The current code does not persist the optional browser/device/platform/IP metadata in this helper.

### Refresh rotation

The current `refreshToken` method:
1. Verifies the JWT refresh signature and extracts the user ID.
2. Starts a Prisma callback transaction.
3. Locks the User row using PostgreSQL `SELECT ... FOR UPDATE`.
4. Checks user active/deleted state.
5. Reads all refresh-token rows for the user and bcrypt-compares each stored hash.
6. Conditionally deletes the matching, unexpired token and requires exactly one deletion.
7. Issues a new token, bcrypt-hashes it and inserts the replacement row.
8. Returns the new access/refresh token pair.

**D1 blocker:** `FOR UPDATE` is PostgreSQL-specific and cannot be carried over as-is. More importantly, the consume-old-token + insert-new-token sequence must be atomic. The D1 Prisma adapter's ignored transaction semantics mean simply retaining the Prisma callback transaction would not preserve the current guarantee. Concurrent refresh attempts must prove exactly one succeeds and no successful rotation loses its replacement token.

The current per-user read-and-bcrypt-scan also scales with the number of retained device tokens. A future D1 design should evaluate a deterministic lookup key/digest strategy, token identifiers, and explicit device-session policy without weakening token secrecy or compatibility.

### Forgot password

The current flow:
1. Finds a user by normalized email.
2. Deletes all existing reset-token rows for that user.
3. Generates a random 32-byte token, stores its SHA-256 hash with a one-hour expiry.
4. Emails the raw token in a reset link.

The generic response avoids revealing whether the account exists. Email is a password-related message, consistent with the project's email policy.

**D1 risks:** delete-old + insert-new is currently two separate writes. Concurrent requests can race and leave more than one active token. The current schema has a unique token value, but no unique-per-user constraint. Decide and test the intended single-active-reset-token semantics before porting.

### Reset password

The current flow:
1. Hashes the presented raw token and finds its row.
2. Checks expiry.
3. Hashes the new password.
4. In a Prisma callback transaction, conditionally deletes the still-valid token and requires exactly one deletion, updates the User password hash, and deletes all refresh tokens for that user.

**Critical atomicity requirement:** token consumption, password update and refresh-session revocation must succeed or fail as one logical operation. If only some writes persist, a reset token could be consumed without changing the password, or a password could change while old refresh sessions remain valid. The D1 adapter's Prisma transaction API is not sufficient evidence of atomicity. Implement this with a tested D1-native atomic batch or another proven consistency mechanism, including concurrent replay tests.

## 3. Required D1 proof before implementation

1. Verify UUID/CUID generation, unique token, nullable fields, timestamp defaults and UTC expiry comparisons in isolated fixture tables.
2. Verify FK cascade behaviour with a minimal fixture User.
3. Test simultaneous refresh attempts using the same token: exactly one winner, one replacement token, no orphan/duplicate session.
4. Test password-reset token replacement under concurrent forgot-password requests.
5. Test simultaneous reset attempts with the same raw token: exactly one winner.
6. Inject failures between token consumption, password update and refresh-token deletion; verify no partial state is visible.
7. Verify user deletion cascades to both token tables.
8. Keep raw tokens out of storage and logs; continue storing only the existing hashes.
9. Preserve API response shapes and existing seven-day/one-hour expiry policies unless a separately approved product decision changes them.

## 4. Decision

**Do not port these auth workflows to D1 yet.** The scalar field types are ordinary text/nullable text/timestamps, but the important risks are relational integrity, concurrency and multi-write atomicity, not simple SQL type compatibility. Refresh rotation and password reset are security-critical and must be redesigned and tested against D1-native atomic operations before any production traffic is considered.

The existing PostgreSQL schema and auth implementation remain unchanged. This audit does not provision or access a remote D1 database.
