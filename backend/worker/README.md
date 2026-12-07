# Backend Worker runtime proof

This is an isolated Hono-on-Workers runtime proof. It is deliberately separate
from the existing website Worker and NestJS backend.

## Scope

- Exposes only `GET /health`.
- Uses no NestJS modules, Prisma, D1, R2, secrets, production routes, or external services.
- Does not replace or proxy the existing API.
- `workers_dev` and preview URLs are disabled; the CI check is local/dry-run only.

## Local verification

```sh
npm install
npm run check
npm run dev
```

Then request `http://localhost:8787/health`. Expected JSON:

```json
{
  "status": "ok",
  "service": "rentitease-backend-worker-prototype"
}
```

This proves only that the isolated Hono Worker entrypoint bundles and runs.
It does not prove NestJS service compatibility or D1/Prisma correctness.


## Private R2 signing primitive

The prototype includes `src/storage/r2-presigner.ts` for short-lived, S3-compatible R2 GET URL signing using the Workers Web Crypto API. The local probe uses synthetic credentials only. The presigner is not mounted as a public media endpoint and must only be called after the caller has verified property ownership or listing visibility. Do not add public bucket access or store the generated URL as the durable media identity; D1 stores the private object key.

Live R2 configuration and secrets are intentionally absent. Do not place access keys in `wrangler.jsonc` or source control; configure them as Worker secrets only after staging authorization and upload flows are implemented and approved.

## Firebase ID token verification boundary

The Worker now contains src/auth/firebase-id-token.ts. It verifies Firebase Authentication ID tokens using Google's fixed Secure Token JWKS endpoint and Web Crypto RS256. It validates the key ID and algorithm, RSA signature, Firebase issuer and project audience, subject, expiry, issued-at and auth-time claims, and optional email claim types. It does not accept a client-selected key URL or algorithm and has no unsigned fallback. The Worker test uses a generated synthetic RSA keypair and injected JWKS response; it never contacts Firebase or uses a production token.

The verifier caches the fixed Google JWKS response per Worker isolate, deduplicates concurrent refreshes, honors the response max-age with a one-hour default and a six-hour maximum, and never uses expired keys after a failed refresh. An unknown kid causes one forced refresh; the token is rejected if the refreshed set still has no matching key. The response shape and RSA signing-key fields are validated before import. Synthetic tests cover cache reuse, successful key rotation, and rejection after an unsuccessful rotation refresh.

The verifier is not yet wired to an application route. Before use, bind the project ID from deployment-specific Worker configuration, use strict Bearer-token extraction, and map verified Firebase uid to the canonical D1 User via the firebaseUid mapping. Never trust email alone as account identity. Add a reviewed revocation/disabled-user policy and rate limits before exposing authenticated routes. A verified Firebase identity alone does not authorize access to a Property or its R2 object.


## Canonical Firebase user mapping

`src/auth/canonical-user.ts` resolves a cryptographically verified Firebase UID through the canonical D1 `User.firebaseUid` unique field. It returns only the canonical application ID, name, email, and role, and rejects unknown, inactive, soft-deleted, or malformed identities. The resolver does not look up by email, auto-create a User, or silently link an existing account based on a Firebase email claim. Account creation/linking must remain an explicit, separately reviewed onboarding flow.

The local D1 integration probe creates and removes a synthetic canonical User and verifies UID-only lookup, role retrieval, unknown UID rejection, inactive/deleted account rejection, and invalid UID handling. This is not yet an HTTP authentication middleware or a deployed identity route. The middleware composes strict Bearer extraction, configured Firebase project ID, JWKS caching/rotation behavior, and the resolver. It remains unmounted from application endpoints pending review of revocation/disabled-user policy and resource-level authorization. Property authorization remains a separate check.


## Firebase Bearer authentication middleware

`src/auth/firebase-auth-middleware.ts` provides a reusable Hono middleware factory. It accepts only a single strict `Authorization: Bearer <token>` value, requires `FIREBASE_PROJECT_ID` in Worker bindings, verifies the Firebase ID token, resolves its UID to an active canonical D1 user, and attaches the canonical user and verified Firebase identity to request context. Missing/malformed credentials and invalid tokens return 401; missing Firebase configuration or an unavailable account store returns 503.

The local middleware probe injects a synthetic verifier and resolver to test missing, malformed, wrong-scheme, invalid, and successful requests. No real token or Firebase project configuration is used. The middleware is not yet attached to product API routes; this prototype still exposes only its isolated probe routes. Do not treat middleware authentication as property authorization: each handler must independently enforce owner/admin/public listing visibility before accessing property records or issuing private R2 URLs. JWKS caching and one-time unknown-key refresh/rotation handling are implemented and covered by synthetic CI probes. The middleware remains unmounted from product routes pending revocation/disabled-user policy and resource-level authorization review.


## D1 schema coverage

The D1 Prisma schema is intentionally partial. See
[`docs/d1-schema-coverage.md`](docs/d1-schema-coverage.md) for the exact
missing model/enum inventory and required completion gates, and
[`docs/d1-field-parity-audit.md`](docs/d1-field-parity-audit.md) for the
shared-model field-name/type and enum-member comparison plus known mapping gaps.
A passing Worker prototype CI run does not imply full schema parity or migration
readiness.


## Public property discovery (prototype)

The Hono Worker now mounts `GET /properties` as a public catalog slice. It
filters strictly to verified, available listings in the `PUBLISHED` lifecycle
state and excludes listings owned by inactive or soft-deleted accounts. When
`PROPERTY_MARKETPLACE_ENABLED` is not exactly `true`, discovery is restricted
to `RENT`; when enabled, the six transaction categories can be filtered.

Supported query filters include search, city, locality, pincode, transaction
type, property type, furnishing, bedrooms, bathrooms, price range, area range,
parking, pet friendliness, amenities, pagination, and an allowlisted sort
field/order. Prices are accepted in rupees and compared against the canonical
integer-paise D1 columns.

Public serialization converts money fields back to rupees and strips legacy
media URLs, storage identifiers, video references, survey references, and
private R2 object keys. Image metadata can be returned, but the Worker does not
issue signed R2 URLs in this route. A separate, authorization-checked media
delivery flow is still required before any property media is displayed.

The local Worker CI probe tests query validation, filter forwarding, pagination,
money conversion, private-field stripping, and the mounted empty-catalog
response. This is a compatibility slice, not yet full parity with NestJS
reviews/favorites/rating aggregation, nearby search, home-screen aggregation,
view tracking, premium contact gating, or signed media delivery. Those remain
separate migration tasks.


## Public property detail (prototype)

`GET /properties/:id` returns an individual listing only when it is verified,
available, in the `PUBLISHED` lifecycle state, and owned by an active,
non-deleted account. The six-category marketplace flag is respected; when it
is not enabled, only RENT listings are discoverable. Private drafts and
submitted listings remain hidden from this unauthenticated route.

The response reuses the public catalog serializer, including rupee conversion
and removal of legacy media URLs, storage IDs, private R2 object keys, video
references, and survey references. It currently returns the public owner
display name, amenity/image metadata, and view count. Review/favorite aggregates,
published YouTube reel metadata, private-owner preview access, and short-lived
R2 media URLs are not yet ported.

Static routes such as `/properties/my-properties` are registered before the
dynamic detail route to avoid route shadowing. Worker CI covers safe detail
serialization, missing/private listing concealment, and hidden diagnostic
endpoints in normal mode.


## Public property home aggregation (prototype)

`GET /properties/home` returns the home-screen featured RENT listings, latest
public listings, and popular city/locality groups. All listing queries require
verified, available, `PUBLISHED` rows belonging to active, non-deleted owners;
the marketplace feature flag controls whether non-RENT categories appear in
the latest section. Money and media fields use the same safe public serializer
as catalog/detail.

The D1 schema now includes the canonical `Favorite` and `Review` models in
migration `0021_create_favorites_and_reviews.sql`. Favorites are unique per
user/property and indexed by user/creation time; reviews are unique per
user/property and indexed by property and property/creation time. Both tables
enforce cascading foreign keys to canonical `User` and `Property` rows. The
schema parity check validates their Prisma fields and SQL column contracts.

The home response now includes `featured`, `latest`, `mostFavorited`,
`topRated`, and `popularLocalities`. The Worker orders favorites by the related
favorite count and returns that count as `favorites`. It computes each top-rated
listing's one-decimal average and review count from its reviews, then sorts by
average rating, matching the NestJS home aggregation shape. All four property
sections apply the stricter public visibility and active-owner filters. Synthetic
CI checks verify the count, average, sort order, and private-field stripping.


## Favorites API

The Worker now exposes the authenticated compatibility routes POST /favorites/:propertyId, GET /favorites, DELETE /favorites/:propertyId, and GET /favorites/check/:propertyId. Every route resolves the RentItEase application JWT to the canonical active D1 user; callers cannot supply or override userId. Adding a favorite requires a verified, available, published listing and an active owner, and respects the marketplace feature gate. Duplicate adds return a 400 response, removal is scoped to the caller's compound user/property key, and the check response reports the caller's own favorite state. The list is newest-first, hides listings that are no longer public, exposes only the owner's ID (not contact details), and serializes property media without legacy URLs or private R2 object keys. CI runs synthetic coverage for tenant isolation, duplicate handling, hidden listings, safe serialization, check, and removal; the diagnostic endpoint is disabled outside prototype test mode.


## Nearby property discovery and view tracking

`GET /properties/nearby?latitude=...&longitude=...&radius=5` now mirrors the
NestJS nearby-search contract. It validates latitude/longitude and a 0.1–100 km
radius, queries a bounded microdegree coordinate window from D1, then applies
Haversine distance filtering, nearest-first ordering, and a 100-result cap.
Only verified, available, `PUBLISHED` listings owned by active, non-deleted
accounts are candidates; the marketplace flag restricts results to RENT when
disabled. The response includes distance and rating summary but strips raw
coordinates and private media identifiers.

Authenticated `POST /properties/:id/view` increments the canonical
`Property.viewCount` only for a regular USER viewing another owner's public
listing. Owner self-views and ADMIN views are not counted. Private, unavailable,
unverified, non-published, or marketplace-hidden listings return not found.
The route uses the canonical application JWT middleware and does not accept a
client-supplied user ID or view count.

Worker CI runs synthetic tests for coordinate validation, radius filtering,
distance ordering, rating summaries, coordinate privacy, and view-count
authorization. The diagnostic test endpoints are confirmed unavailable when
prototype test mode is disabled. These routes are prototype compatibility
slices; no production deployment or data mutation is performed.


## Property visit and marketplace enquiry schema foundation

The Worker Prisma schema and D1 migration
`0022_create_property_visits_and_enquiries.sql` now represent the canonical
`PropertyVisit` and `PropertyEnquiry` tables. Visit statuses are constrained
to PENDING, APPROVED, REJECTED, CANCELLED, and COMPLETED. Enquiry statuses are
constrained to OPEN, CONTACTED, and CLOSED. Both tables enforce cascading
foreign keys to canonical users and properties and include the canonical
tenant/sender, property, date, and status indexes.

Visit scheduling, owner approval, cancellation/completion transitions, and participant query/update APIs are now mounted as separate authenticated slices. Property Enquiry APIs are also mounted: `POST /property-enquiries`, `GET /property-enquiries/mine`, `GET /property-enquiries/owner`, and `PATCH /property-enquiries/:id/status`. Enquiries are gated by `PROPERTY_MARKETPLACE_ENABLED=true`, exclude RENT and self-enquiries, require a verified/available listing and a 5–2000 character message, and permit only the listing owner or ADMIN to update OPEN/CONTACTED/CLOSED status. The create route is limited to five requests per minute. The D1 table and Prisma model were added in migration 0022. Synthetic CI covers the feature flag, validation, participant scopes, and status permissions. Notification delivery and Booking/Lease remain separate pending slices; the Worker must not create a booking without an approved rental visit or port the booking/payment state machine without explicit handling for D1 atomicity and currency paise mappings.


## Property visit lifecycle API

The Worker now mounts authenticated visit status transitions using the canonical
application JWT and active D1 user identity:

- `PATCH /property-visits/:id/approve` — property owner or ADMIN; PENDING to APPROVED
- `PATCH /property-visits/:id/reject` — property owner or ADMIN; PENDING to REJECTED
- `PATCH /property-visits/:id/complete` — property owner or ADMIN; APPROVED to COMPLETED
- `PATCH /property-visits/:id/cancel` — visit tenant, property owner, or ADMIN; any non-terminal state to CANCELLED

Each action verifies visit ownership/participation server-side. Status changes
use conditional `updateMany` compare-and-set writes, so a concurrent/stale
transition cannot overwrite a newer status; a lost race returns HTTP 409.
Completed and cancelled visits cannot be cancelled again. Missing visits return
404 and unrelated users receive 403. No caller-supplied tenant or owner ID is
trusted.

Synthetic Worker CI covers role authorization, allowed and rejected state
transitions, terminal-state protection, missing records, and concurrent
compare-and-set conflicts. The diagnostic endpoint is available only in
`PROTOTYPE_TEST_MODE=true`; normal-mode CI verifies it returns 404.

Visit request and lifecycle notifications now persist an in-app notification and delayed D1 push-outbox event through one atomic batch; FCM delivery/retry processing remains outstanding. Booking/lease remain separate.


### Property visit booking and query APIs

The Worker prototype now mounts authenticated visit routes using canonical application JWT identity:

- `POST /property-visits` creates a request only for a verified, available, published `RENT` listing; rejects self-booking, invalid/past dates, unknown fields, notes over 500 characters, and accounts reaching 50 requests in one hour.
- `GET /property-visits` returns the caller's tenant visit history; ADMIN receives the all-visits view, matching NestJS.
- `GET /property-visits/owner` returns requests for properties owned by the canonical caller.
- `GET /property-visits/:id` is limited to the tenant, property owner, or ADMIN.

D1 migration `0023_unique_active_property_visit_slot.sql` adds a partial unique index for each property/time pair while the visit is PENDING or APPROVED, preventing simultaneous duplicate bookings. Rejected, cancelled, and completed visits release the slot. Creation and query handlers have synthetic authorization/validation tests; the CI probe is disabled in normal Worker mode.

`PATCH /property-visits/:id` allows the tenant, property owner, or ADMIN to edit only PENDING visits (future date and notes); `propertyId` is accepted for DTO compatibility but is not reassigned. `DELETE /property-visits/:id` allows only a participant or ADMIN and removes the visit record. Both operations use canonical identity and D1-backed persistence. Synthetic tests and CI assertions cover authorization and update/delete behavior.

Authenticated in-app notification routes now match the NestJS controller: `GET /notifications?page=1&limit=20`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`, and `DELETE /notifications/:id`. Reads, counts, marking, and deletion are scoped to the canonical JWT user; page/limit validation caps page size at 100. Synthetic tests cover tenant isolation, pagination, unread counts, mark-read, mark-all, and delete.

Migration `0024_create_notification_outbox.sql` adds the canonical `NotificationOutbox` and `NotificationOutboxDelivery` tables, idempotency keys, one-delivery-per-device uniqueness, bounded attempt counters, status CHECK constraints, and cascading user/notification/device foreign keys. Worker Prisma models preserve the canonical outbox fields while using D1-compatible SQLite types. CI applies the migration to isolated local D1 and probes defaults, JSON payload round-trip, uniqueness, status checks, and cascade cleanup. The Worker also mounts authenticated `POST /push-notifications/register` and `DELETE /push-notifications/unregister`. Device tokens are upserted by their unique token, ownership follows the authenticated user, and unregister only removes the caller's own token. Synthetic CI covers validation and ownership transfer. Visit request and lifecycle transitions now enqueue the in-app notification and delayed outbox event with a single D1 batch; notification enqueue is best-effort and does not roll back a successful visit operation. The NestJS Property Enquiry service has no notification side effect. FCM delivery/retry processing remains outstanding. Production deployment and data migration remain gated.


## Firebase Cloud Messaging HTTP v1 transport

The Worker prototype includes a provider-only FCM HTTP v1 sender in
`src/notifications/firebase-fcm-http-v1.ts`. It signs OAuth assertions with
Workers Web Crypto, caches access tokens per isolate, and sends the existing
notification title/body plus string data to the configured Firebase project.
The credential must be supplied only as the Worker secret
`FIREBASE_SERVICE_ACCOUNT_JSON`; no credential is committed or configured by
this prototype. Synthetic tests use an ephemeral RSA keypair and mocked Google
endpoints. See [firebase-fcm-http-v1.md](docs/firebase-fcm-http-v1.md).

This is not yet a live push-delivery worker. D1 outbox claiming, per-device
delivery processing, retries, invalid-token cleanup, and a scheduled trigger
remain pending. Do not infer that FCM delivery is active from the presence of
the transport module.


## Scheduled D1 notification delivery

The D1 outbox processor now claims due events with conditional SQL updates and two-minute leases, creates per-device delivery rows, checks user push preferences, records successful sends, retries transient failures with capped exponential backoff, removes confirmed unregistered tokens, and reconciles event terminal states. A one-minute scheduled trigger is configured. The scheduled handler deliberately does nothing until `FIREBASE_SERVICE_ACCOUNT_JSON` is configured as a Worker secret; it never claims outbox rows without credentials. Local D1 integration tests exercise successful delivery, preference opt-out, retry recovery, invalid-token cleanup, concurrent event claims, and normal-mode diagnostic isolation. This remains prototype code and has not been deployed or given live credentials.
