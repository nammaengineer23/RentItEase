# Cloudflare Workers + D1 Migration Prototype

Status: Prototype planning; no production runtime or database changes.

## Goals

- Preserve the existing NestJS modules, controllers, DTOs, guards, services, and API contract where technically feasible.
- Evaluate Hono as the Cloudflare Worker Fetch entrypoint and compatibility boundary.
- Evaluate Prisma against Cloudflare D1 using SQLite semantics and the supported D1 driver/adapter for the selected Prisma version.
- Keep the existing Cloud Run/PostgreSQL deployment unchanged until the prototype and staged migration are accepted.
- Keep the existing Flutter web/static-site Worker separate from the API Worker.

## Architecture constraints

1. Hono is the Worker-native request router. It is not assumed to be a drop-in NestJS HTTP adapter.
2. NestJS-on-Workers compatibility is an experiment, not a design guarantee. The prototype must prove bootstrap, routing, validation, dependency injection, request lifecycle, and error handling in the actual Worker runtime.
3. Prisma schemas and migrations are provider-specific. The D1 schema must use SQLite-compatible types and constraints; PostgreSQL migrations must remain intact for the existing deployment until retirement is explicitly approved.
4. Database access should be isolated behind repository/service boundaries so domain behavior is not coupled to PostgreSQL-only SQL or provider-specific features.
5. Do not introduce a second Prisma client or duplicate global database module. The existing duplicate Prisma service/module registration must be resolved as part of the migration design.
6. Do not move all existing backend modules into the first prototype. Start with a minimal health endpoint and one isolated D1 read/write path.
7. Do not change Firebase Auth, Firebase App Check, FCM, Razorpay, SMTP, profile-image storage, or other integrations in the prototype unless a separate compatibility test requires it.
8. Property photos and original property videos are intended for private R2 storage with short-lived signed access only after existing authorization checks. Do not migrate profile images or chat attachments by assumption.
9. Social video rendering/publishing, filesystem/temp-file use, native binaries, and long-running jobs require separate runtime assessments. They are not part of the minimal Worker prototype.

## Property-media multipart prototype status

The Worker branch now contains an owner-authenticated multipart upload path for property images and original owner-uploaded videos:

- `POST /properties/:id/media/multipart` creates the R2 multipart upload and persists its server-controlled upload intent/session in D1.
- `POST /properties/:id/media/multipart/:sessionId/parts?partNumber=N` streams one fixed-size part through the Worker, uses an exclusive D1 part claim, and records the R2 ETag only after upload success.
- `POST /properties/:id/media/multipart/:sessionId/complete` checks the exact contiguous receipt set, completes R2 with server-recorded ETags, verifies final object size/content type with HEAD, then atomically persists the media row, completes the upload intent, and marks the D1 session complete.

Completion recovery is deliberately idempotent across the R2/D1 boundary. If R2 completion succeeds but the D1 batch fails or the Worker crashes, a later retry checks the canonical object key with R2 HEAD first and reuses the verified object rather than completing the multipart upload a second time. A retry state and lease are persisted in D1; only a current lease can commit completion. The media row, upload-intent status, and session status are committed in one D1 batch.

Generic orphan cleanup remains IMAGE-only. Original videos are not eligible for generic deletion because their YouTube publication evidence and retention lifecycle must be preserved. Generated reels are also excluded. Original-video deletion needs a separate publication-aware lifecycle.

Prototype boundaries:
- The routes return unavailable until the private `R2_MEDIA_BUCKET` binding is configured in the Worker environment. No binding or deployment is performed by these commits.
- Synthetic R2 tests use fake buckets and explicitly report `realR2Accessed: false`; they do not prove a live Cloudflare R2 integration.
- Confirm the Cloudflare zone Maximum Upload Size before choosing a production part size. Do not assume a 32 MiB or other part will pass ingress limits.
- No automatic scheduler or production cleanup execution is enabled by this prototype. No production R2 object is read, written, or deleted.

## Prototype acceptance gates

- [ ] Worker starts in local Wrangler dev and in a separate staging Worker environment.
- [ ] Hono receives Fetch requests and returns the expected API response.
- [ ] NestJS bootstrap works in the actual Workers runtime without relying on a Node HTTP listener.
- [ ] NestJS validation, guards, exception filters, interceptors, and request context behave as expected for the tested endpoint.
- [ ] Prisma uses the documented D1 binding/adapter for the pinned Prisma version.
- [ ] A real D1 write followed by a read succeeds; no in-memory mock is accepted as proof.
- [ ] /api/v1/health response contract matches the existing API contract.
- [ ] Automated tests and GitHub Actions pass.
- [ ] No production secrets, production database, production DNS, or production storage are accessed or modified.

## Stop conditions

Stop and reassess the architecture if NestJS requires unsupported Node APIs, a Node HTTP server, unsupported native modules, or runtime behavior that cannot be safely implemented on Workers. Do not silently replace NestJS business logic with a Hono rewrite. Evaluate a separate NestJS-compatible runtime (for example, Cloudflare Containers) while retaining Hono only as an edge/router layer if needed.

## Database portability policy

- Keep PostgreSQL schema and migration history unchanged during prototype work.
- Create a separate SQLite/D1 schema and migration history for D1.
- Inventory PostgreSQL-specific enums, Decimal/native column annotations, JSON behavior, transactions, constraints, indexes, and query semantics before porting each model.
- Avoid raw provider-specific SQL in domain services; where unavoidable, isolate it behind a provider-specific repository implementation.
- Do not assume a schema provider switch alone converts an existing PostgreSQL schema into a correct D1 schema.

## Rollout policy

Staging first. No production cutover, destructive database operation, DNS change, or retirement of Cloud Run/PostgreSQL without explicit approval after end-to-end acceptance and a verified backup/rollback plan.