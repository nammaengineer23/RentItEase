# NestJS refresh-token rotation — D1 compatibility audit

**Status:** source audit and repository design only. No D1 refresh-rotation implementation, live refresh endpoint, secret provisioning, or deployment is included.

## 1. Current PostgreSQL behavior

Source: `backend/src/modules/auth/auth.service.ts`, methods `createSession`, `saveRefreshToken`, `refreshToken`, `generateTokens`, `logout`, `resetPassword`, and `changePassword`.

### Token issuance

- Access and refresh JWTs both carry `sub=userId` and `email`.
- Access JWT uses `JWT_ACCESS_SECRET` and configured `JWT_ACCESS_EXPIRES_IN` (default 15 minutes).
- Refresh JWT uses the separate `JWT_REFRESH_SECRET` and a seven-day expiry.
- Refresh JWT is currently signed by Nest's default HMAC algorithm (HS256 in the current jsonwebtoken default). Unlike the access JWT, refresh signing/verification has not yet been explicitly pinned to HS256.
- A bcrypt hash (cost 10) of the complete raw refresh JWT is stored in `RefreshToken.hashedToken`; raw refresh JWT is returned to the client and is not stored.
- Each login/session creates a new refresh-token row with a seven-day database expiry. Device metadata fields are nullable and are not populated by the current `saveRefreshToken` call.

### Refresh request

1. Verify the submitted refresh JWT with `JWT_REFRESH_SECRET`. The service currently relies on the JWT library's default accepted algorithm set; explicitly restrict it to HS256 before a Worker port.
2. Read `sub`; reject missing/blank subject.
3. Start a PostgreSQL transaction and lock the corresponding User row using `SELECT ... FOR UPDATE`.
4. Load the user and reject missing, inactive, or soft-deleted accounts.
5. Load all refresh rows for that user and bcrypt-compare the submitted raw JWT against each stored hash.
6. Reject if no hash matches or if the matched row's `expiresAt <= now`.
7. Conditionally delete exactly the matched row by row ID, user ID, and strict expiry (`expiresAt > now`); reject unless exactly one row was consumed.
8. Generate a new access JWT and refresh JWT using the current database email.
9. Bcrypt-hash the new refresh JWT and insert a new seven-day row in the same transaction.
10. Return the new token pair only after transaction commit.

The row lock serializes refresh attempts for the same user, while the conditional delete ensures a token is consumed only once. Other sessions belonging to that user remain valid.

### Related revocation behavior

- Logout deletes every refresh-token row for the user. Existing access JWTs are not immediately revoked; they remain usable until expiry unless the canonical user becomes inactive/deleted.
- Password reset and change-password delete every refresh-token row for the user in their respective database transactions.
- Refresh rejects inactive and soft-deleted users even if their refresh row still exists.
- There is no explicit session-family reuse detection or automatic revocation of all sessions after a replay attempt; the losing replay is simply unauthorized.
- The refresh JWT itself has no `jti`, issuer, or audience requirement in the current service.

## 2. D1 incompatibility and recommended compare-and-swap

D1 does not provide the PostgreSQL row-lock/interactive-transaction semantics used by the current method. A read-then-delete sequence by itself is unsafe.

Recommended D1 flow:

1. Verify refresh JWT signature, expiry, and required `sub` using `JWT_REFRESH_SECRET`; reject access tokens and malformed subjects.
2. Load the canonical active, non-deleted user from D1.
3. Read that user's refresh rows and bcrypt-compare the submitted raw token against each `hashedToken`. Do not attempt to compare bcrypt hashes in SQL.
4. For the matching row, generate the replacement JWT pair using the current D1 email and bcrypt-hash the replacement refresh JWT.
5. Perform a single guarded D1 compare-and-swap update on that exact refresh row:
   - match `id`, `userId`, and the exact previously read `hashedToken`;
   - require `expiresAt > now`;
   - require an `EXISTS` canonical User row with `isActive = 1 AND deletedAt IS NULL`;
   - replace `hashedToken` and `expiresAt` with the replacement hash and seven-day expiry.
6. Return tokens only when the update reports exactly one changed row. Zero changes means another request consumed/rotated the token, it expired, or the account became ineligible; return the same unauthorized result.
7. Treat D1 errors and ambiguous transport outcomes as internal/indeterminate failures. Never blindly retry a rotation batch or return the generated token pair unless the CAS is confirmed.

Updating the existing row in place is a deliberate D1 implementation choice. It preserves the logical one-session-to-one-refresh-token behavior while making the old hash replacement a single-statement CAS. It keeps that row's optional device metadata; current NestJS refresh creates a new row with null metadata. No current caller-visible session ID is returned, but confirm no future API contract depends on row identity before implementation. An alternative delete-plus-insert batch is acceptable only if the insert is guarded by the exact successful consume operation and failure rollback is proven.

## 2.2 Worker HS256 refresh-JWT verifier

The Worker now has an isolated `verifyRentItEaseRefreshToken` verifier for the NestJS refresh-token contract. It requires HS256, rejects unsupported critical/b64 header extensions, verifies the signature using a dedicated secret input, validates `sub`, `email`, integer `iat`/`exp`, expiry and optional `nbf`, and enforces token/secret size limits.

The synthetic probe `POST /db/application-refresh-jwt-test` covers:
- valid NestJS-shaped HS256 token acceptance;
- expired and future-not-before rejection;
- signature tampering rejection;
- rejection of a token signed with the access-token secret;
- rejection when the verifier is given the access-token secret;
- malformed token rejection.

The probe signs synthetic fixtures with separate test-only access and refresh secrets. No production secret is read or returned. The Worker environment interface reserves `JWT_REFRESH_SECRET` for future secret-store wiring; this verifier is not mounted as a refresh endpoint and does not query D1, compare stored refresh hashes, or rotate sessions. Database eligibility and CAS rotation remain separate required steps.

## 2.3 Canonical refresh-user eligibility resolver

The Worker now exposes `resolveCanonicalRefreshUser`, which delegates the refresh JWT subject to the existing canonical application-user lookup by D1 user ID. It deliberately ignores the refresh JWT's email claim. The canonical database email and role are returned for downstream token issuance and authorization; the old token's email must never be copied into replacement tokens.

The isolated `POST /db/application-refresh-user-test` probe and CI assertions cover:
- active canonical user resolution and canonical email/role return;
- stale or attacker-controlled token email being ignored;
- missing, inactive, soft-deleted, invalid-role, and malformed-subject rejection;
- database lookup errors propagating so the caller can fail closed rather than treating an outage as an unknown user.

The tests use synthetic in-memory records only. They do not access D1 rows, read secrets, compare refresh hashes, rotate sessions, or expose a live auth route. The existing application-JWT D1 user probe separately exercises the shared canonical lookup against synthetic D1 User rows.

## 2.4 Stored refresh-session matching

Added `findCanonicalRefreshSession` as a read-only application service. It first resolves the signed JWT subject against the active, non-deleted canonical user, then queries only that user's stored refresh rows and compares the presented JWT against each stored bcrypt hash using the Worker-compatible bcryptjs adapter. It requires the matched row's expiry to be strictly later than the supplied clock; equality is expired. It returns the canonical database user (including current email) with the matched session, never the token email.

The service does not consume, update, or rotate a session. It intentionally propagates canonical-user and session-store errors so an eventual route can fail closed. It compares every unexpired candidate rather than stopping at the first match; duplicate matching rows are rejected as an inconsistent state. Malformed stored hashes are ignored by the strict bcrypt adapter.

The isolated `POST /db/application-refresh-session-test` probe covers valid NestJS-compatible bcrypt hash matching, wrong token, malformed token/hash, exact expiry boundary, inactive/deleted user, duplicate matches, canonical email, and database error propagation. It uses synthetic in-memory records and generated synthetic bcrypt hashes only; it does not query D1 or touch any persisted refresh row.

This stage does not yet solve concurrency. The next stage must consume the exact matched row with one guarded D1 compare-and-swap operation, including row ID, user ID, previously read hash, expiry, and active/non-deleted user predicate. Only a single changed row may authorize subsequent token issuance. The CAS and replacement-write semantics must be proven before any live refresh handler is considered.


## 2.1 Worker bcrypt compatibility proof

The Worker uses the pure-JavaScript `bcryptjs` implementation at cost 10 to avoid native Node addons in the Workers runtime. Its adapter rejects malformed hashes and oversized inputs before comparison.

The Worker CI now installs the backend's pinned dependency tree and uses the same native `bcrypt` package declared by NestJS to generate a cost-10 hash for a fixed synthetic token. CI submits that token/hash fixture to the local Worker endpoint `POST /db/auth-refresh-bcrypt-test`. The Worker must:
- verify the native NestJS-generated hash using `bcryptjs`;
- reject a different token against that hash;
- independently prove its own cost-10 hash/compare round trip;
- reject malformed hash and empty-token inputs.

This is a cross-runtime encoding/verification compatibility test using synthetic data only. It does not use user refresh tokens, secrets, production D1, or a live refresh endpoint. It does not prove JWT verification or rotation correctness.

### Why the CAS is safe

Two requests may both read the same bcrypt hash and both pass bcrypt comparison. Only the first conditional update can match the old hash. After it changes the hash, the second update's old-hash predicate matches zero rows. The update also checks strict expiry and canonical account eligibility at the write boundary, so stale preflight reads do not authorize rotation.

A request must never update a different session row merely because it belongs to the same user. Multiple independent device sessions remain independently refreshable.


## 3.1 Synthetic D1 CAS proof added

The Worker now exposes a test-only `POST /db/auth-refresh-cas-test` endpoint over the production-shaped `AuthPortUserProbe` and `AuthPortRefreshTokenProbe` fixtures. CI invokes it against local D1.

Verified by the endpoint:
- two concurrent CAS updates against the same old hash produce exactly one changed row and one zero-change loser;
- replay using the old hash changes zero rows;
- two independent sessions for the same user rotate independently;
- optional device metadata survives in-place hash replacement;
- expired rows, inactive accounts, and soft-deleted accounts cannot rotate.

**Boundary:** these are synthetic prevalidated hash strings, not real bcrypt output, and the endpoint does not mint or verify refresh JWTs. It proves the D1 write-side compare-and-swap only. The full Worker refresh implementation still needs real JWT verification, bcrypt comparison, canonical user lookup, account/password/logout race tests, and error/ambiguous-response handling. The endpoint is not an application auth route.

## 2.5 Guarded D1 refresh-session compare-and-swap service

Added `consumeCanonicalRefreshSessionCas`. It performs one D1 `UPDATE` against the exact matched row and predicates on session ID, canonical user ID, exact previously-read bcrypt hash, strict `expiresAt > now`, and an `EXISTS` active/non-deleted canonical user row. The application table target is `RefreshToken` / `User`; the explicit test-only target is `AuthPortRefreshTokenProbe` / `AuthPortUserProbe`. Table names are selected from a fixed internal union, never caller-provided SQL.

The replacement hash must be a well-formed bcrypt cost-10 hash and the replacement expiry must be later than the supplied clock. Exactly one changed row returns success; zero changes returns a losing/invalid result; failed D1 execution or unexpected change counts throw. This function does not mint tokens or expose an HTTP route.

The existing synthetic D1 CAS probe now invokes this shared service and uses real synthetic bcrypt cost-10 hashes. It checks the same-token concurrent race (one winner, one loser), replay, independent sessions, preserved device metadata, expired session, inactive user, and soft-deleted user. The test remains isolated to probe tables and synthetic data.

**Revocation ordering probe added:** the D1 CAS endpoint now exercises both deterministic operation orders for logout and password revocation using synthetic users and bcrypt hashes. For each operation, it verifies (a) CAS first, then revocation deletes the replacement session; and (b) revocation first, then CAS changes zero rows. Password revocation models the password-hash update and deletion of every refresh row in the same D1 batch, matching the existing NestJS transaction boundary. This is a real D1 ordering/atomic-batch probe, not a timing-based concurrency simulation. It does not yet prove behavior through a production repository abstraction or ambiguous network response handling.

**Important remaining blockers:** token generation/issuance is not implemented. A future caller must withhold the token pair unless CAS is confirmed exactly once; ambiguous D1 transport outcomes must never trigger blind retries or token delivery. Add failure-injection coverage around the application-level issuance boundary before a live handler is considered. No live route is mounted.

## 3. Required D1 tests before implementation acceptance

Use isolated synthetic fixtures and real D1 SQL; do not use production credentials or real JWTs.

1. **Single rotation:** valid raw refresh JWT matches its bcrypt hash; one CAS succeeds; new bcrypt hash and seven-day expiry are stored.
2. **Replay:** submit the old token again; CAS changes zero rows and returns unauthorized.
3. **Concurrent same-token race:** run two rotations after both have pre-read and bcrypt-matched the old token; exactly one CAS changes one row, the other changes zero.
4. **Different sessions:** two valid refresh tokens for one user can rotate independently; rotating one does not revoke the other.
5. **Wrong user/session:** a row ID from another user cannot be rotated even if supplied to the repository.
6. **Expired JWT:** cryptographic JWT expiry is rejected before DB rotation.
7. **Database expiry boundary:** `expiresAt = now` is rejected; only strict `expiresAt > now` is valid, preserving milliseconds and UTC serialization.
8. **Inactive/soft-deleted/missing user:** CAS changes zero rows.
9. **Account deactivation race:** user deactivation concurrent with rotation cannot result in a successful rotation after the account is ineligible.
10. **Password reset/change-password race:** refresh cannot leave a valid new refresh row after a password operation revokes all sessions. This requires an explicit D1 concurrency test for both operation orders.
11. **Logout race:** logout concurrent with rotation must have defined linearizable behavior; no session should silently survive a logout that is ordered after the rotation.
12. **Ambiguous response:** do not retry; verify the old token is not reusable, and surface an indeterminate result rather than falsely claiming success or invalidity.
13. **Algorithm/key separation:** reject HS384/other algorithms, access JWTs, wrong refresh secret, and malformed tokens.
14. **Canonical email:** replacement access/refresh JWTs use the current D1 email, not the email claim from the old token.
15. **Failure injection:** a failed D1 write leaves the original hash and expiry unchanged.

## 4. PostgreSQL refresh-JWT hardening completed

This branch now pins refresh-token signing and verification explicitly to HS256 in NestJS, matching the access-token hardening. `AuthService.generateTokens()` signs refresh JWTs with `JWT_REFRESH_SECRET`, `algorithm: 'HS256'`, and the existing seven-day lifetime. `AuthService.refreshToken()` verifies with the same separate secret and `algorithms: ['HS256']`.

The new `backend/src/modules/auth/refresh-jwt.compatibility.spec.ts` verifies:
- refresh JWTs use HS256, the separate refresh secret, and seven-day expiry;
- access-secret tokens are rejected by refresh-secret verification;
- HS384 tokens are rejected;
- expired refresh JWTs are rejected.

The separate access-token compatibility suite verifies the complementary access-token contract. This is a compatibility/security hardening change, not a token format change for correctly issued existing HS256 refresh JWTs.

## 5. Scope and safety boundary

- This audit does not implement refresh rotation in Worker.
- Existing `AuthPort*Probe` tables are test fixtures, not a production D1 auth schema.
- Existing reset/revoke D1 probes do not prove refresh rotation, logout races, or refresh-vs-password-change races.
- No production PostgreSQL schema/migration, production data, Firebase, R2, DNS, API route, or deployment is changed.
- Do not mount the application JWT middleware or expose a refresh endpoint until this design and its tests are reviewed and explicitly approved.


## 2.6 Token release boundary and ambiguous D1 outcomes

Added `consumeThenReleaseRefreshTokenPair` as a small application-boundary primitive. It prepares the replacement pair privately, invokes the CAS operation once, and returns only the access/refresh pair after an explicit `true` result. A confirmed CAS loss returns `null`. A thrown D1 error—including a simulated response loss after the database committed—propagates without returning either token. Preparation failures do not invoke CAS, and malformed token pairs are rejected.

The synthetic Worker probe covers confirmed success, CAS loss, ambiguous post-commit transport failure, preparation failure, malformed prepared values, and an unexpected/non-boolean consume result. Only the literal boolean `true` authorizes release; `false` returns `null`, while `undefined` or any other unexpected result throws. CI asserts the unexpected-result callback is invoked once and no token pair is released.

**Operational constraint:** callers must not automatically retry a thrown CAS operation. If D1 committed but the response was lost, the old token may already be consumed and the replacement is intentionally withheld. This can require the user to authenticate again, but avoids returning credentials on an uncertain write outcome. The helper is not mounted as a live refresh endpoint and does not mint JWTs itself. All `/db/*` diagnostic and synthetic routes are now denied with 404 unless `PROTOTYPE_TEST_MODE=true` is explicitly supplied; the checked-in Wrangler config does not enable that flag. CI starts one local Worker with the flag for probe execution and a second normal-mode Worker to verify both diagnostic and synthetic endpoints remain inaccessible by default.
