# D1 authentication repository contract — password reset

**Status:** design contract only; not a production implementation.

**Scope:** Define the behavior a future D1-backed auth repository must preserve when replacing the current NestJS/PostgreSQL password-reset persistence. This document does not change the existing API, PostgreSQL schema, production auth, secrets, routes, or deployments.

## 1. Compatibility baseline

The current NestJS implementation in `backend/src/modules/auth/auth.service.ts`:

- Normalizes email with trim + lowercase for forgot-password lookup.
- Returns the same generic success response for unknown accounts and accounts without a password hash; neither case issues a token or sends mail.
- Generates a cryptographically random 32-byte raw token, stores only its SHA-256 hash, and gives it a one-hour lifetime.
- Sends the raw token only in the password-reset email link after persistence.
- During reset, hashes the supplied raw token, rejects missing/expired tokens, hashes the new password with bcrypt cost 10, then transactionally consumes the still-valid token, updates the password, and deletes all refresh tokens for that user.
- Uses a strict expiry condition: `expiresAt > now`. Equality is expired.
- Does not currently add an explicit active-account or soft-delete eligibility predicate in `resetPassword`.

Do not change these behaviors as an accidental consequence of the D1 port. In particular, the account eligibility policy remains a product/security decision, not an implementation detail.

## 2. Repository-facing contract

The application/service layer should depend on a narrow port rather than Prisma transaction APIs:

```ts
type ResetPasswordResult =
  | { status: 'consumed' }
  | { status: 'invalid_or_expired' };

interface PasswordResetRepository {
  findValidResetToken(tokenHash: string, now: Date): Promise<{
    id: string;
    userId: string;
    expiresAt: Date;
  } | null>;

  consumeResetAndRevokeSessions(input: {
    tokenHash: string;
    newPasswordHash: string;
    now: Date;
  }): Promise<ResetPasswordResult>;
}
```

The preflight lookup is useful for matching the existing flow, but it is not the concurrency control. The conditional write inside `consumeResetAndRevokeSessions` is authoritative and must recheck expiry at the supplied operation time.

The service must continue to:
- Hash the raw token with SHA-256 before repository access.
- Hash the new password using the existing bcrypt cost.
- Never pass or persist the raw reset token in the repository.
- Treat a losing concurrent consumer as `invalid_or_expired`, not as success.
- Return success only after the repository confirms the atomic operation committed.

## 3. D1 implementation requirements

Do not call Prisma `$transaction` or rely on Prisma interactive transactions for this path. Use a dedicated D1 repository adapter that owns a single `D1Database.batch()` operation for the multi-table state change.

For a valid token, the batch must implement the equivalent of these guarded operations, in order:

1. Update exactly the associated user's password hash and `updatedAt`, only if the matching token hash is still unexpired and the user satisfies the explicitly selected account-eligibility policy.
2. Delete that user's refresh tokens, guarded by the same matching, unexpired token and user eligibility predicates.
3. Consume the matching reset token, again guarded by the same unexpired-token and user eligibility predicates.

The same predicate set must be used by all statements. Do not let the refresh-token deletion or reset-token consumption proceed when the user update is ineligible. The foreign-key relationship between reset token and user must remain enforced.

D1 batch atomicity is the rollback boundary: a SQL/constraint failure in any statement must roll back the entire batch. A successful batch must leave all three postconditions true:
- The password hash is the requested new hash.
- The consumed reset token no longer exists.
- No refresh tokens remain for that user.

A losing concurrent attempt must leave the winner's password untouched and must not delete additional session rows. Concurrent attempts should serialize through D1's batch execution and the token's conditional existence/expiry predicate.

### Affected-row handling

The adapter must inspect each returned statement's `meta.changes` and verify the expected result shape. For a valid eligible token, expect one user update, one reset-token deletion, and zero-or-more refresh-token deletions. For an invalid, expired, already-consumed, or ineligible token, expect no state changes.

Important: checking `meta.changes` happens after the batch has committed; it cannot itself roll the batch back. Therefore, all statements must be guarded so they either all target the same eligible token/user state or all become no-ops. A post-batch mismatch is an integrity/operational error to alert and investigate, not a reason to report successful reset. Do not claim row-count inspection alone provides transactional rollback.

### Error mapping

- No matching valid token / token already consumed / expiry boundary reached: return `invalid_or_expired` and preserve the existing API unauthorized response.
- D1 unavailable, batch rejected, constraint failure, or unexpected affected-row shape: surface an internal repository error; do not convert it to invalid-token success.
- Never log raw tokens, password values, reset links, or full credential-bearing request bodies.
- Do not automatically retry a batch after an ambiguous transport failure unless the caller first re-establishes state. The first attempt may have committed even if its response was lost.

### Ambiguous transport outcome — current API limitation

The current password-reset API has no client-supplied idempotency key and no durable reset-operation receipt. Consequently, after D1 commits but the response is lost, the server cannot safely distinguish that completed operation from a reset consumed by another request. A second attempt with the same token will correctly observe an invalid/consumed token, but that result alone cannot tell the client whether the new password was already applied.

For the initial D1 port:
- Never retry the batch automatically after a timeout, connection reset, or lost response.
- Do not translate an ambiguous outcome into success or invalid-token; surface an internal/indeterminate operation error and emit a sanitized operational metric/log.
- Do not retry the reset POST automatically from the Flutter client after a transport-ambiguous result. The user can try signing in with the newly chosen password; if that does not work, request a fresh reset link and repeat the reset.
- A subsequent read may help operations investigate, but a token-missing check is not proof that this particular request changed the password; another actor may have consumed it.

If seamless safe retry becomes a product requirement, design a separate additive API contract using a client-generated idempotency key and a durable operation receipt written atomically with the password update, session revocation, and token consumption. The receipt must be scoped to the authenticated reset-token identity, expire safely, and return the original outcome for a replay. Do not add a receipt table or change the public API as part of this repository-contract probe without a separate schema/API review.

## 4. Timestamp representation

Prisma D1 round-trip tests observed the same instant represented as:
- Prisma Date: `2027-01-01T00:00:00.123Z`
- Raw D1 text: `2027-01-01T00:00:00.123+00:00`

These are equivalent instants but not identical strings. Any raw-SQL repository must use one canonical UTC serialization for both stored timestamps and comparison parameters. Recommended helper: serialize UTC ISO strings and replace the terminal `Z` with `+00:00` to match the adapter's observed representation. Do not mix `Z` and `+00:00` lexicographic comparisons.

Preserve millisecond precision. The strict comparison is `expiresAt > now`; a token expiring at exactly `now` is invalid. Keep direct-SQL and Prisma-backed boundary tests.

## 5. Account eligibility policy — unresolved

The current NestJS reset method does not explicitly reject inactive or soft-deleted users. The existing production-shaped D1 probe currently includes `isActive = 1 AND deletedAt IS NULL`, which is stricter.

Before implementing the production repository, the product/security owner must explicitly choose one policy:
- **Compatibility policy:** allow reset for any user with a valid reset token, matching the current NestJS method; or
- **Hardened policy:** reject inactive and/or soft-deleted accounts, with the intended behavior documented and tested against the PostgreSQL implementation too.

Do not silently select the hardened policy during migration. If a policy predicate is selected, apply it consistently to the user update, refresh-token deletion, and reset-token consumption statements.

## 6. Required contract tests before production use

Run equivalent behavior tests against PostgreSQL (current implementation) and the D1 repository adapter:

1. Valid token updates password, consumes token, and revokes every refresh token.
2. Unknown, malformed, expired, and exactly-at-expiry tokens do not change password or sessions.
3. Two simultaneous reset attempts produce one winner and one invalid/expired loser.
4. A SQL/constraint failure in a later batch statement rolls back password update, token consumption, and refresh revocation.
5. A token for one user cannot update another user or revoke another user's sessions.
6. The chosen inactive/soft-deleted account policy is identical across PostgreSQL and D1.
7. Raw token never appears in persisted data or logs; only its SHA-256 hash is stored.
8. Millisecond timestamp round-trip and strict expiry comparisons behave identically.
9. An ambiguous request/transport failure does not cause a blind duplicate retry or false success.
10. Existing API response/error semantics remain unchanged.

### Cross-user isolation probe

The isolated `/db/auth-port-reset-cross-user-test` probe supplies a valid reset token owned by synthetic user A alongside user B's ID. All three guarded statements must report zero changes; both passwords, A's reset token, and both users' refresh tokens must remain unchanged. This verifies the SQL predicate shape against a mismatched token/user pair only. It does not replace service-layer authorization, raw-token hashing, or a production repository test.

## 7. Evidence boundary

The current Worker prototype's Prisma-backed token-model probe covers schema mapping, generated defaults, CRUD, timestamp round-trips, and expiry filters. The production-shaped reset/revoke/concurrency/rollback probes use direct `D1Database.batch()` SQL and isolated fixtures. They are not a production repository implementation and do not establish end-to-end equivalence with PostgreSQL.

No production database, live authentication route, secret, or deployment is modified by this contract.
