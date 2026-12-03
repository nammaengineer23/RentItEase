# D1-safe authentication token port plan

Status: design proposal only. No production authentication service, PostgreSQL schema, or deployed resource is changed by this document.

## Scope

This plan covers refresh-token rotation, password-reset token issuance, and password-reset consumption. The Worker prototype currently uses isolated fixture models; those fixtures are not the production `User`, `RefreshToken`, or `PasswordResetToken` models.

The existing NestJS implementation must not be copied unchanged to D1. In particular, its PostgreSQL row-locking query (`FOR UPDATE`) and Prisma callback transaction are not portable to the Prisma D1 adapter. D1 batch behavior must be used deliberately and verified against the exact SQL and schema before any production workflow is ported.

## Non-negotiable invariants

- A refresh token can be rotated at most once. Concurrent requests using the same old token must yield at most one successful replacement.
- A password-reset token can change a password at most once and only while unexpired and belonging to the intended user.
- Password reset must revoke that user's refresh tokens as part of the same atomic database operation.
- Replacing outstanding password-reset tokens must leave no more than one active token for the user.
- Never return a newly generated access/refresh-token pair unless the database confirms the old refresh token was consumed and its replacement persisted.
- Never send the password-reset email until the replacement token is persisted. The raw token is emailed; only its digest is stored.
- Preserve the existing password-reset email policy. Do not introduce operational email notifications.
- Do not weaken token entropy, hashing, expiry, account-state checks, or authorization to make the D1 port easier.

## Proposed D1 operation patterns

### Refresh-token rotation

1. Validate the presented JWT signature, issuer, audience, expiry, and relevant claims in the Worker before touching D1.
2. Resolve the presented token to exactly one stored token record. Prefer an indexed token identifier such as a JWT `jti` only if a separately reviewed token-format migration is approved; do not silently change the current token format. Verify the stored token hash using the existing secure comparison approach.
3. Generate the replacement token pair and hash the new refresh token before the database batch. If generation or hashing fails, leave the old token untouched.
4. Execute one D1 batch containing a conditional replacement insert (insert only if the old token row still exists, is unexpired, and belongs to an active, non-deleted user) followed by a conditional delete of that exact old row. Both statements must be scoped by the user and old token identifier.
5. Require the insert and delete change counts to each be exactly one. If either is not one, do not return the generated pair; treat the attempt as a lost race or invalid token. Verify this exact pattern with a concurrent test using the production-equivalent schema and SQL before adopting it.

The prototype's concurrent refresh-rotation test currently exercises the isolated fixture equivalent. It does not yet prove the production schema, JWT claims, account-state predicates, or token-hash lookup implementation.

### Password-reset token issuance

1. Normalize the email and resolve the account using the same account-enumeration policy as the current service.
2. Generate a high-entropy raw token and its digest before writing.
3. In one D1 batch, delete existing reset tokens for that user and insert the new digest with its expiry.
4. Confirm the insert succeeded before attempting delivery. Send the raw token only after persistence.
5. Define an explicit delivery-failure policy before implementation (for example, invalidate the just-created token and allow a safe retry, or introduce a durable delivery outbox). Do not leave an undocumented assumption that email delivery and D1 writes are one transaction.

The prototype's concurrent issuance test currently checks that two competing delete-and-insert batches leave one active fixture token. It does not test email delivery or account-enumeration behavior.

### Password-reset consumption

1. Hash the proposed new password before the batch; do not hold a database operation open while doing expensive password hashing.
2. Use a single D1 batch with conditional SQL:
   - update the intended user's password only when a matching, unexpired reset-token digest still exists for that user and the account is eligible;
   - delete that exact reset token using the same user, digest, and expiry predicates;
   - revoke all refresh tokens for that user.
3. The batch must be atomic. Require the password update and token deletion to affect exactly one row. If the token is absent, expired, already consumed, or belongs to another user, no password change may occur.
4. Test two concurrent consumers, expired tokens, wrong-user tokens, account deactivation/deletion, and failure injection at each statement boundary. Also test that refresh-token revocation rolls back if any required operation fails.

The current prototype has concurrency and deliberate batch-failure probes against isolated token fixtures. The complete production-equivalent reset-consumption statement sequence and account-state predicates remain to be implemented and tested.

## Required validation before production port

- Recreate the exact production token fields, indexes, uniqueness constraints, foreign keys, and account-state fields in an isolated D1 schema; do not treat the minimal fixture as equivalent.
- Test the precise SQL and statement ordering above with two or more simultaneous callers.
- Verify D1 batch rollback on failures for every multi-write workflow.
- Verify result metadata/change counts and behavior when conditional statements affect zero rows.
- Test token expiry boundaries, duplicate tokens, deleted/deactivated users, password reset revocation, and retry behavior.
- Review JWT signing/verification compatibility, secret handling, bcrypt/hash runtime compatibility, rate limiting, and abuse protections separately.
- Keep PostgreSQL and Cloud Run untouched until the prototype is accepted and an explicit staging migration is approved.

## Current status and next gate

The isolated Worker prototype CI passed on commit `a45738ddd2dd241790ed4a1b0cdee1cb9046a137`, including its concurrent forgot-password replacement assertions. This is a prototype milestone, not production readiness.

Next gate: build production-equivalent D1 auth-token schema fixtures and test the complete password-reset consume-and-revoke sequence before changing any live NestJS auth code.
