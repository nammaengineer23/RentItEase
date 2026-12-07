# D1 forgot-password compatibility audit

**Status:** design/audit only; no production repository or live email flow is implemented here.

## Current NestJS behavior

The current `AuthService.forgotPassword` implementation:

1. Trims and lowercases the submitted email, then performs an exact user lookup.
2. Returns the same generic success response when the account is unknown or has an empty password hash (including Google-only accounts); it does not create a reset token or send mail in those cases.
3. Deletes all existing reset tokens for the user in one Prisma operation.
4. Generates 32 cryptographically random bytes and encodes them as 64 lowercase hexadecimal characters.
5. Stores only the SHA-256 hex digest, with a one-hour expiry.
6. Sends the raw token only in the reset link after the database delete/create operations have completed.
7. Awaits mail delivery. If mail delivery fails, the request errors but the newly persisted token remains valid and the previous token has already been deleted.

The delete and create are separate database operations, not one transaction. If creation fails after deletion, the user's previous valid reset token is lost. Concurrent requests can also interleave the delete/create sequence.

## Worker application handler boundary

A provider-neutral Hono handler and synthetic contract test now exist at
`src/auth/auth-forgot-password-route.ts` and
`src/auth/auth-forgot-password-route.synthetic-test.ts`. The handler:
- normalizes email before calling the repository port;
- preserves the generic response for unknown and passwordless recipients;
- creates a 32-byte random token, stores only its SHA-256 digest, and sets a one-hour expiry;
- sends the raw token only to an injected mail adapter after persistence;
- validates that the configured reset URL uses HTTPS.

This is an application-layer contract only. It is intentionally **not mounted as a public Worker endpoint**: there is no selected/configured production mail provider or bound secret yet, and a route that creates reset tokens without a deliverable email would strand users. The D1 repository adapter for `PasswordResetRepository` is also not yet implemented. The existing `/db/*` test endpoint exercises only synthetic fixtures and remains gated by `PROTOTYPE_TEST_MODE`.

The handler currently keeps the public response generic if the injected mail adapter throws, while the NestJS service propagates the delivery error. This is a deliberate anti-enumeration response choice in the prototype and must be explicitly accepted or changed before parity sign-off. A persisted token remains valid after delivery failure in either case.

## D1 probe coverage already present

The Worker prototype contains isolated direct-D1 probes for:

- Generic response parity for unknown and Google-only/no-password accounts.
- Replacing an existing token with a SHA-256 digest, preserving a one-hour expiry, and characterizing the state after simulated SMTP failure.
- Comparing the current split delete/insert sequence with a single D1 batch when the replacement insert fails due to a unique-token collision.
- Concurrent replacement batches, including repeated independent fixture users, asserting exactly one active reset token remains per user.

These routes use synthetic fixture tables and direct D1 SQL. They do not call the NestJS service, send email, or exercise a production D1 repository. The concurrent replacement probe demonstrates the final single-token invariant under its test workload; it is not a proof of every possible request/mail delivery interleaving.

## Recommended D1 persistence contract

For an eligible account, use one D1 `batch()` containing:
1. Delete existing reset tokens for that user.
2. Insert the newly generated SHA-256 token digest and one-hour expiry.

This makes replacement persistence atomic: if the insert fails, the delete is rolled back and the previous token remains. That is safer than the current PostgreSQL split sequence, but it is a deliberate failure-mode improvement and should be documented as such. It does not alter the generic API response or token format.

The raw token must never be included in SQL parameters, logs, telemetry, or repository method inputs except as part of the outbound reset link assembled by the application/email layer. The repository should accept only the digest and metadata.

## Mail delivery and concurrency limitations

Keep the current order of operations for initial compatibility: persist the replacement token, then send the email. Therefore a mail failure can still leave the new token valid while the HTTP request reports an error. Do not delete the new token automatically on mail failure: that could race with another request and invalidate a later token.

There is also an inherent stale-email race: request A can persist token A, request B can replace it with token B, and then request A's email may arrive after B's email. Token A is correctly invalidated by B's replacement. A D1 batch cannot atomically include SMTP delivery, so it cannot eliminate this ordering problem. A transactional outbox or versioned delivery coordination would be a separate architecture change and is not included in this prototype.

## Required tests before production use

1. Unknown email and empty-password account return identical generic success with no token or email.
2. Eligible account stores only the SHA-256 digest, with exactly the expected one-hour expiry; raw token is sent only to the mail layer.
3. Successful replacement leaves exactly one current reset token.
4. A failed replacement insert rolls back the preceding delete and preserves the previous token.
5. Concurrent requests leave one current token; only the token matching the final stored digest can reset the password.
6. Mail failure after persistence leaves the new digest stored, matching the current service behavior.
7. Interleaved request/mail completion is explicitly characterized so stale email links are understood and do not result in false success.
8. API response remains generic and does not disclose account existence.

## Evidence boundary

Existing Worker routes test D1 SQL behavior against synthetic fixtures only. They are useful persistence probes, not end-to-end tests of the future D1 repository, mail delivery, or production authentication. No PostgreSQL schema, production database, live SMTP account, secret, route, or deployment is changed by this audit.

## D1 repository implementation status (2026-12-07)

The prototype now includes `src/auth/password-reset.d1-repository.ts`, a concrete adapter for the canonical tables from migration `0015`:

- recipient lookup reads the canonical user's password hash and preserves the generic response for passwordless accounts;
- token replacement uses one D1 batch for delete + digest insert;
- token lookup enforces strict expiry (`expiresAt > now`);
- token consumption batches the conditional password update, refresh-session deletion scoped through the still-present reset token, and token deletion;
- the public `POST /auth/reset-password` handler now uses this repository rather than embedding SQL in the route.

The adapter accepts only token digests. The raw token remains in the application handler and outbound reset link only. The route does not mount forgot-password: mail delivery is still unconfigured, and the D1 recipient/replacement adapter must not be mistaken for a complete user-facing reset-email flow.

**Validation boundary:** the current change is covered by Worker TypeScript/bundle and existing synthetic handler checks when Actions completes. A dedicated local-D1 integration probe for this adapter (including rollback on replacement collision and one-winner concurrent consumption) remains required before treating persistence behavior as accepted. No production D1 database, live account, mail provider, secret, or deployment was changed.

## Local D1 repository integration probe (2026-12-07)

A guarded `POST /db/password-reset-d1-repository-test` now exercises the concrete adapter against the migrated canonical D1 tables using uniquely named synthetic User, PasswordResetToken, and RefreshToken rows. CI asserts:
- canonical recipient lookup;
- failed replacement insert rolls back the preceding delete and preserves the prior token;
- successful replacement leaves only the new digest;
- strict expiry rejects a token at the exact expiry boundary;
- two concurrent consumers yield exactly one winner;
- the winner changes the owning account password, consumes the token, and revokes only that account's refresh sessions;
- replay is rejected.

The probe cleans up its synthetic rows in a `finally` block and is behind the existing `PROTOTYPE_TEST_MODE=true` middleware. The default Worker mode additionally asserts that this route returns 404. This provides actual local-D1 SQL integration evidence, not production acceptance or a live-email test.
