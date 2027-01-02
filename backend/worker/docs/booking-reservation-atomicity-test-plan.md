# Booking reservation atomicity test plan

**Status:** test design only. No canonical Booking schema, route, or migration is introduced by this document.

## Why the current probe is not enough

The local-D1 storage probe validates constraints and conditional state transitions in isolation. It does **not** prove that a Booking insert and the Property `PUBLISHED + isAvailable` to `BOOKED + unavailable` transition commit or roll back as one unit. Do not describe the current probe as an atomicity test.

## Required implementation harness

Use a disposable local D1 database and exercise the same Cloudflare Worker D1 API shape intended for production:

- Use `D1Database.batch([...])` for the multi-statement write unit. Do not substitute separate `exec()` calls or sequential `prepare().run()` calls and call them atomic.
- Inspect each result's `meta.changes`; a zero-row conditional update is a conflict, not success.
- If any statement fails, verify the whole batch is rolled back and no partial reservation remains.
- Keep the test harness and fixture isolated from `backend/worker/prisma/schema.prisma` and canonical migrations.
- Never use `--remote`; use a temporary Wrangler local state directory and synthetic IDs only.

## D1 batch algorithm to test

The Worker already has a production-shaped D1 batch pattern in `src/storage/youtube-publish.d1-store.ts`: build prepared statements, call `db.batch(statements)`, then require each result to be successful with the expected `meta.changes`. Reuse that approach, but keep the Booking fixture isolated.

For the reservation fixture, add a synthetic `reservationToken` column to the probe Property table (not the canonical schema). Each create attempt gets an unguessable per-attempt token:

1. Statement A conditionally updates the property:
   `UPDATE booking_probe_property SET lifecycle_status='BOOKED', is_available=0, reservation_token=? WHERE id=? AND lifecycle_status='PUBLISHED' AND is_available=1 AND reservation_token IS NULL`.
2. Statement B inserts the booking with `active_property_key=propertyId` only by selecting from that property where `reservation_token=? AND lifecycle_status='BOOKED' AND is_available=0`. The insert must affect exactly one row.
3. Execute A and B in one `db.batch([A, B])`. Accept only when both results succeed and each reports exactly one changed row. A batch error must reject the attempt; a zero-change result is a conflict and must never be reported as success.
4. For a zero-change result in a batch that nevertheless commits, the token-gated insert ensures no booking row can be created unless statement A reserved the property for this attempt. If either statement throws (for example a duplicate visit), D1 batch transaction rollback must restore the property.
5. Terminal release is also one batch: conditionally transition the booking from its expected active state and clear its active key; then restore the property only if its lifecycle is still BOOKED and its reservation token/property key still matches the booking. Require both changes to equal one. A stale lifecycle state must not be overwritten.

The reservation token is a probe-only concurrency primitive to test the two-statement protocol. Before any canonical implementation, decide whether the canonical model should use a reservation token, a conditional property update plus insert-select, or a different single-winner invariant. Do not add this field to the application Prisma schema as part of this probe.

## Test cases

1. **Successful create:** batch inserts one booking and reserves the property. Assert exactly one booking exists, property is BOOKED/unavailable, and the active reservation key equals the property ID.
2. **Property precondition fails:** property is not PUBLISHED or is unavailable. Assert the operation reports conflict and no booking row exists.
3. **Insert fails after reservation update:** deliberately force a booking constraint failure within the same batch. Assert the property update is rolled back and remains in its original state.
4. **Reservation update affects zero rows:** simulate a competing reservation before the batch. Assert no second booking is persisted, and the existing booking/property state remains unchanged.
5. **Two contenders:** run two create attempts against the same property using separate requests. Assert no more than one succeeds, one active key exists, and the property is reserved exactly once.
6. **Terminal release:** reject/cancel/complete using an expected-state conditional update and clear the active key in the same atomic write unit. Assert the property is restored only when its lifecycle is still BOOKED.
7. **Stale release:** after another lifecycle actor changes the property away from BOOKED, attempt terminal release. Assert the newer property lifecycle is not overwritten.
8. **Rollback during release:** force a failure in one statement of the release batch. Assert both booking status/key and property lifecycle remain unchanged.

## Isolated harness boundary

The Worker entrypoint already contains prototype-only D1 integration routes guarded by `PROTOTYPE_TEST_MODE`. For Booking, prefer a dedicated probe entrypoint and Wrangler config rather than adding another diagnostic route to the main application Worker. This keeps the synthetic reservation test surface out of the application bundle and avoids coupling the fixture to the full application migrations.

The dedicated local harness should:

- Bind only a disposable local D1 database and apply only `booking-storage-probe.sql`.
- Expose a single test invocation to the CI runner, then exit; do not deploy this entrypoint or enable a public Worker URL.
- Run with a temporary Wrangler persistence directory and a fixed local-only database ID.
- Fail closed if configured for remote execution; the script should never accept a remote flag or Cloudflare credentials.
- Return named assertions for successful reservation, failed precondition, failed-insert rollback, contention, terminal release, stale release, and failed-release rollback.

This is preferable to placing Booking probe routes behind the main Worker’s prototype flag: the latter would still enlarge the application Worker’s test surface and could be accidentally configured in a non-test environment.

## Acceptance criteria

- Tests run in CI against disposable local D1 only.
- Tests use D1 batch semantics and prove rollback, not merely SQL constraint behavior.
- Concurrency test is deterministic or uses bounded repeated contention with invariant assertions; avoid timing-only sleeps.
- Error mapping is stable and distinguishes eligibility/precondition conflicts from unexpected storage failures.
- No payment, lease, account deletion, R2, Firebase, Neon, remote D1, or production side effects.

## Blockers before canonical Booking implementation

- Product/legal decision on booking evidence retention when a user, property, or visit is deleted.
- Full Worker User/Property/PropertyVisit relation graph review.
- Runtime Prisma D1 BigInt read/write validation (the current probe validates schema and generated SQLite DDL, not the Prisma D1 adapter runtime).
