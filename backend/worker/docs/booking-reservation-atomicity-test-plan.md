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

## Test cases

1. **Successful create:** batch inserts one booking and reserves the property. Assert exactly one booking exists, property is BOOKED/unavailable, and the active reservation key equals the property ID.
2. **Property precondition fails:** property is not PUBLISHED or is unavailable. Assert the operation reports conflict and no booking row exists.
3. **Insert fails after reservation update:** deliberately force a booking constraint failure within the same batch. Assert the property update is rolled back and remains in its original state.
4. **Reservation update affects zero rows:** simulate a competing reservation before the batch. Assert no second booking is persisted, and the existing booking/property state remains unchanged.
5. **Two contenders:** run two create attempts against the same property using separate requests. Assert no more than one succeeds, one active key exists, and the property is reserved exactly once.
6. **Terminal release:** reject/cancel/complete using an expected-state conditional update and clear the active key in the same atomic write unit. Assert the property is restored only when its lifecycle is still BOOKED.
7. **Stale release:** after another lifecycle actor changes the property away from BOOKED, attempt terminal release. Assert the newer property lifecycle is not overwritten.
8. **Rollback during release:** force a failure in one statement of the release batch. Assert both booking status/key and property lifecycle remain unchanged.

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
