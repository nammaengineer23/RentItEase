# Change-password compatibility audit

**Status:** audit/design only. No live Worker password-change route or production D1 repository is implemented by this note.

**Source reviewed:** `backend/src/modules/auth/auth.service.ts` on `migration/cloudflare-workers-d1-prototype`.

## Existing NestJS behavior

The current `AuthService.changePassword(userId, dto)` flow:

1. Loads the user by canonical authenticated `userId`.
2. Rejects a missing user.
3. Rejects accounts with an empty `passwordHash` (password authentication unavailable).
4. Verifies `oldPassword` against the stored bcrypt hash.
5. Hashes `newPassword` with bcrypt cost 10.
6. In one PostgreSQL transaction, updates the password hash and deletes every refresh-token row for that user.
7. Returns success only after the transaction completes.

The method does not explicitly check `isActive` or `deletedAt` in its own user lookup. Those checks may be enforced earlier by authentication middleware, but the service method itself only checks that the user exists and has a password hash. A Worker port must not silently introduce a different account eligibility policy.

## Worker prototype status

The Worker Prisma schema contains the canonical `User` and `RefreshToken` models. Existing D1 probes characterize password-reset/session-revocation atomicity and refresh-token CAS ordering, but there is no production change-password repository adapter or live Worker password-change endpoint in this prototype.

The current `PasswordResetRepository` port is specifically for forgotten-password flows; it is not a substitute for a change-password port.

## Required D1 application contract

A future Worker application use case should:

- Obtain `userId` only from the authenticated canonical application principal; never accept a target user ID from the request body.
- Fetch the current password hash from the canonical user record.
- Reject missing users and passwordless accounts using the existing API error semantics.
- Verify the supplied old password using the existing bcrypt-compatible implementation and cost/format policy.
- Hash the new password with bcrypt cost 10.
- Execute password update and deletion of all refresh sessions in one D1 `batch()`.
- Guard both statements with the same canonical user identity and selected account-eligibility predicates.
- Return success only after the batch is confirmed; do not retry blindly after an ambiguous transport failure.
- Never log old/new passwords, password hashes, access tokens, or refresh tokens.

The batch must be atomic: a failure in either statement must leave the old password and all prior refresh sessions intact. A successful operation must leave the new password hash in place and zero refresh-token rows for that user.

## Concurrency with refresh rotation

Refresh rotation uses a conditional update against the exact previously matched refresh hash and verifies that the canonical user is active and not soft-deleted. Password change revokes all refresh rows.

The required linearization behavior is:

- If rotation commits first, password change must subsequently revoke the replacement session.
- If password change commits first, a later rotation using the old session must fail because the row has been deleted.
- A rotation must never recreate a session after password change has completed.

The D1 prototype already has deterministic ordering probes for password-reset revocation versus refresh CAS. Before reusing that evidence for change-password, add a dedicated test that executes the exact future change-password repository batch in both orderings. Do not infer end-to-end coverage from the password-reset fixture.

## Required contract tests before production use

1. Correct old password updates the password hash and revokes all refresh sessions.
2. Incorrect old password leaves password and sessions unchanged.
3. Missing user and passwordless account preserve current API errors and do not mutate state.
4. The authenticated user identity is the only account target; caller-supplied IDs cannot redirect the update.
5. A D1 failure in the batch rolls back both password update and session deletion.
6. Concurrent refresh rotation and password change satisfy both linearization orderings above.
7. Password change does not revoke another user's sessions.
8. bcrypt cost/format and password validation remain compatible with NestJS.
9. An ambiguous batch transport outcome is not blindly retried or reported as confirmed success.
10. PostgreSQL and D1 tests agree on account eligibility and response/error semantics.

## Explicit policy boundary

The current service method does not itself reject inactive or soft-deleted accounts. The authentication guard may already prevent such callers, but that must be verified at the route boundary before choosing a D1 predicate. Do not copy the stricter password-reset fixture predicate into change-password without establishing the authenticated-principal contract and testing both backends.

No PostgreSQL schema, production data, secret, live route, or deployment was changed.
