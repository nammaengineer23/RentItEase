# Password reset compatibility audit

**Scope:** Compare the existing NestJS `AuthService.forgotPassword` and `AuthService.resetPassword` implementation with the isolated D1 auth-token prototype. This is an audit note only; it does not change production auth behavior, PostgreSQL schema, or deployment configuration.

**Source reviewed:** `backend/src/modules/auth/auth.service.ts` on `audit/cloudshell-security-work-20261202`.

## Existing API behavior

### Forgot password

1. Normalize the submitted email with trim + lowercase and look up the user by unique email.
2. If no user exists, or `passwordHash` is empty, return the same generic success message without issuing a token or sending mail.
3. For an eligible password-bearing account, delete all existing password-reset tokens for that user.
4. Generate 32 random bytes as a hex token; store only its SHA-256 hash.
5. Set expiry to one hour from issuance.
6. Send the raw token in the configured reset URL by the password-reset email service.
7. The delete and create are separate Prisma operations, not one transaction. Concurrent requests can interleave; a failed create after deletion can also leave the user without a valid reset token. Mail is sent after persistence; a mail failure can leave a valid stored token even though the request errors.

### Reset password

1. SHA-256 hash the supplied raw token and look up the unique stored hash.
2. Reject a missing or already expired token.
3. Hash the new password with bcrypt cost 10.
4. In one PostgreSQL transaction: conditionally consume the still-unexpired token; reject unless exactly one row was deleted; update the user's password hash; delete all refresh tokens for that user.
5. Return success after commit.

The current method does **not** explicitly reject inactive or soft-deleted users during reset. The user update is by ID only. Token preflight occurs before the transaction, but the conditional delete inside the transaction rechecks expiry and ensures a single consumer.

## D1 prototype coverage

The isolated prototype now demonstrates:
- Conditional, single-winner reset-token consumption under concurrent requests.
- Atomic password update + token consumption + refresh-token revocation.
- Rollback when a later operation in the batch violates a unique constraint.
- Concurrent forgot-password token replacement resulting in exactly one retained token.

The latest Worker Prototype, Backend CI, and Flutter Fast Check workflows passed on commit `33ea9ba8e7548b36bb1415a8999e6af3216481db`.

### Execution boundary (important)

The Prisma-backed token-model probe verifies D1 schema mapping, generated defaults, CRUD, timestamp round-trips, and expiry filters through Prisma Client + `@prisma/adapter-d1`. The production-shaped reset/revoke, concurrency, and rollback probes use direct `D1Database.batch()` SQL. They do **not** prove that Prisma interactive transactions work on D1, nor do they exercise a production repository implementation. Keep those claims separate in migration reviews. Any eventual repository must explicitly own conditional writes, batch ordering, affected-row checks, rollback/error mapping, and concurrency behavior without relying on Prisma `$transaction`.

## Compatibility gap requiring a decision

The production-shaped `/db/auth-port-reset-revoke-test` probe conditions its password update on the account being active and not soft-deleted. That is a stricter eligibility rule than the current NestJS `resetPassword` method. Do not silently adopt it as a migration equivalence. Before implementing the production D1 repository path, explicitly decide whether inactive/deleted accounts should be allowed to complete a reset, then add matching PostgreSQL/D1 contract tests.

## Next required contract tests

- Unknown email and empty-password/Google-only account return indistinguishable generic responses and do not create reset tokens.
- Token is stored as SHA-256 only; raw token is only present in the outbound reset link.
- One-hour expiry boundary is enforced both at lookup and conditional consumption.
- Two simultaneous reset attempts yield one success, one rejection, one password update, and zero surviving refresh tokens.
- A failure at each step after token consumption leaves the original password, reset token, and refresh tokens intact.
- Concurrent forgot-password requests leave exactly one valid reset token; failed persistence must not accidentally destroy the previous valid token.
- The isolated `/db/auth-token-atomicity-test` probe now injects a unique-token collision during a replacement batch and verifies that the previous token survives the failed replacement (commit `46a52a72`; CI pending at the time of this note).
- Preserve the existing API response/error semantics and password-reset email policy.

No PostgreSQL migration, production data, secret, route, or deployment was changed.
