# NestJS-to-Hono API migration inventory

**Branch:** `migration/cloudflare-workers-d1-prototype`  
**Purpose:** Establish a source-backed baseline for porting the existing NestJS backend to Cloudflare Workers/Hono.  
**Status:** Inventory baseline only; no production endpoint parity is claimed.

## Executive finding

The current Worker entry point is still a prototype, but it now mounts a limited set of application authentication routes in addition to `GET /health`. The `/db/*` routes are diagnostics and synthetic compatibility probes, protected by `PROTOTYPE_TEST_MODE`; they are not customer-facing application APIs. Mounted auth routes do not yet establish complete Auth module parity.

The Worker contains meaningful authentication, D1/Prisma compatibility, Firebase verification and R2 signing building blocks. Those building blocks do not constitute a complete API port: there are no live Hono routes for the NestJS business modules listed below.

## Source inventory

The NestJS root module at `backend/src/app.module.ts` registers the following application modules:

| NestJS module | Existing controller/service area | Worker application API status |
|---|---|---|
| Auth | authentication, OTP, refresh, password and account lifecycle | Partial auth primitives; no live auth routes |
| Users | user profile and account operations | Not ported |
| Properties | property listing and marketplace lifecycle | Not ported |
| Amenities | amenity catalog | Not ported |
| Uploads | upload operations | Not ported |
| Property Images | property image operations | Not ported |
| Favorites | saved properties | Not ported |
| Property Visits | booking, queries, transitions, update/delete, notifications | Partially ported; notifications pending |
| Property Enquiries | create, sender list, owner inbox, status update | Core routes ported; notification delivery pending |
| Notifications | list, unread count, mark read/all, delete | In-app routes ported; outbox enqueue integration pending |
| Reviews | property reviews | Not ported |
| Settings | user settings | Not ported |
| Owner Dashboard | owner dashboard | Not ported |
| Chat | chat operations | Not ported |
| Lease | lease operations | Not ported |
| Payments | payment operations | Not ported |
| Push Notifications | device registration, enqueue, delivery | Device registration/unregister and visit outbox enqueue ported; FCM worker pending |
| Admin | moderation, search and audit | Not ported |
| Health | health checks | Only prototype `GET /health`; semantics need parity review |
| User Devices | device-token management | Not ported |
| Membership | membership operations | Not ported |
| Premium Listings | premium listing operations | Not ported |
| Invoices | invoice operations | Not ported |
| Booking | booking lifecycle | Not ported |
| Admin Billing | admin membership/plan management | Not ported |
| Social Media | owner consent, activity and publishing workflows | Not ported |
| App Feedback | feedback submission/management | Not ported |

Additional root-level concerns that also require explicit Worker equivalents:
- Global throttling and App Check guards.
- CORS, host validation, request validation and error mapping.
- Mail delivery and OTP infrastructure.
- Firebase Admin operations and identity lifecycle.
- Storage abstraction and private property media access.
- Swagger/API documentation and operational health semantics.
- Background notification outbox processing and scheduled work.

## Current Worker route classification

### Mounted application routes
- `GET /health`: prototype Worker health response. It does not prove D1, Firebase, R2, mail, payment or application readiness.
- `GET /auth/me`: application JWT middleware resolves the canonical D1 user, then returns the authenticated profile.
- `PATCH /auth/me`: application JWT protected profile update; updates the selected profile fields through Prisma.
- `POST /auth/logout`: application JWT protected refresh-session revocation for the canonical user.
- `POST /auth/change-password`: application JWT protected password change; bcrypt verification and D1 batch update/session revocation.
- `POST /auth/reset-password`: public password reset using SHA-256 token digest lookup and D1 repository batch consumption/session revocation.\n- `POST /auth/refresh`: public refresh-token exchange; verifies NestJS-compatible HS256 refresh JWT, matches the bcrypt-backed D1 session for the canonical active user, then performs a conditional D1 compare-and-swap before releasing the replacement access/refresh pair.

These are partial ports only. They still require endpoint-level parity review, staging acceptance, rate-limit/App Check review and end-to-end tests against the Flutter clients. `POST /auth/forgot-password` remains intentionally unmounted until a mail provider is selected and configured.

### Diagnostic and synthetic routes
- All `/db/*` routes are guarded by `PROTOTYPE_TEST_MODE`.
- They cover local D1/Prisma probes, auth/JWT synthetic tests, Firebase token/account checks, R2 presigning checks and property-schema constraint probes.
- They must remain disabled in normal environments and must not be treated as public business endpoints.

## Existing Worker building blocks (not full feature ports)

- Hono application entry point.
- Prisma D1 adapter and generated Worker Prisma client.
- Firebase ID-token verification and canonical Firebase user resolution.
- Application access JWT verification and middleware.
- Refresh-token/session comparison, rotation and CAS components.
- Password-reset repository contract/probe work.
- R2 presigned GET URL helper.
- D1 property schema parity and catalog verification scripts.

These components need production repositories, route handlers, validation, authorization policies, error handling and end-to-end tests before a feature can be marked ported.

## Required endpoint-by-endpoint inventory process

For each NestJS controller:
1. Enumerate every route, HTTP method, path, DTO, query and response shape.
2. Record guards, roles, ownership rules, App Check/throttling and public/private status.
3. Trace each service method to Prisma reads/writes, transactions, Firebase, R2, mail, payment or external APIs.
4. Assign a Hono route and application-service/repository port.
5. Record behavioral differences and explicitly approve any intentional change.
6. Add unit, repository, authorization, concurrency and route-level tests.
7. Verify Flutter callers and staging end-to-end behavior.
8. Mark complete only after all of the above pass; a schema probe or helper function alone is insufficient.

## Sequencing

1. Finish route-level inventory for Auth, Users and Properties first, including shared guards and identity semantics.
2. Inventory the remaining business modules and cross-cutting infrastructure.
3. Build a complete Prisma model and migration coverage matrix against D1. The current four-table Property graph parity manifest is not whole-database coverage.
4. Implement production application services/repositories and Hono routes in bounded feature groups.
5. Port external integrations and background jobs.
6. Run staging acceptance against the Flutter application before considering production cutover.

## Safety boundary

This inventory does not authorize production deployment, DNS/API cutover, D1 production provisioning or migration, remote Firebase changes, production data mutation, or retirement of NestJS/PostgreSQL. Preserve the existing production backend and database until staging acceptance, rollback planning and explicit production approval are complete.


## First-wave endpoint inventory: Auth, Users and Properties

Routes below were read from the current NestJS controllers. All remain **unported as live Hono APIs** at this inventory revision.

### Authentication — `AuthController` (`/auth`)

| Method | Route | NestJS access / behavior notes |
|---|---|---|
| POST | `/auth/register/email-otp/request` | Public; throttled |
| POST | `/auth/register/email-otp/verify` | Public; throttled |
| POST | `/auth/login/phone-otp` | Public; Firebase phone proof; throttled |
| POST | `/auth/register` | Public; throttled |
| POST | `/auth/login` | Public; throttled |
| POST | `/auth/firebase-login` | Public; Firebase login; throttled |
| POST | `/auth/refresh` | Public refresh flow; throttled |
| POST | `/auth/forgot-password` | Public; throttled |
| POST | `/auth/reset-password` | Public; throttled |
| GET | `/auth/me` | JWT protected |
| POST | `/auth/me/photo` | JWT protected; throttled |
| PATCH | `/auth/me` | JWT protected |
| POST | `/auth/logout` | JWT protected |
| POST | `/auth/change-password` | JWT protected |

**Auth port acceptance:** preserve the existing email OTP, phone OTP, password login/register and Firebase login behavior unless an explicit product decision changes it. Preserve JWT/refresh semantics, logout revocation, bcrypt compatibility, generic password-reset responses, account eligibility, rate limits, App Check boundary and authenticated-principal ownership. Do not infer that the existing auth helper files already implement these endpoints.

### Users — `UsersController` (`/users`)

| Method | Route | NestJS access |
|---|---|---|
| PATCH | `/users/request-owner` | JWT protected |
| GET | `/users/owner-requests` | JWT + ADMIN role |
| PATCH | `/users/:id/owner-request/approve` | JWT + ADMIN role |
| PATCH | `/users/:id/owner-request/reject` | JWT + ADMIN role |
| GET | `/users/admin` | JWT + ADMIN role |

**Users port acceptance:** preserve owner-request lifecycle, admin-only review, role transition rules, audit trail and prevention of caller-selected user impersonation.

### Properties — `PropertiesController` (`/properties`)

| Method | Route | NestJS access |
|---|---|---|
| POST | `/properties` | JWT; USER or OWNER |
| POST | `/properties/ai-suggestion` | JWT; USER or OWNER; AI-specific and global throttling |
| GET | `/properties` | Public/optional auth behavior to verify in service |
| POST | `/properties/:id/submit` | JWT; USER or OWNER |
| POST | `/properties/:id/amenities` | JWT protected |
| GET | `/properties/my-properties` | JWT protected |
| GET | `/properties/home` | Public |
| GET | `/properties/nearby` | Public; throttled |
| POST | `/properties/:id/view` | JWT protected |
| GET | `/properties/:id/contact` | JWT protected; throttled |
| GET | `/properties/:id` | Optional JWT |
| PATCH | `/properties/:id` | JWT protected |
| DELETE | `/properties/:id` | JWT protected |

**Property port acceptance:** preserve six transaction categories, draft/submission/approval lifecycle, owner/admin authorization, public visibility rules, optional-auth behavior, property terms acceptance, amenity assignment, contact eligibility, image/media authorization, and search/nearby semantics. Confirm service-level guards and DTO validation before implementing routes; controller decorators alone do not fully define authorization.

### Inventory caveats

- This is a controller route inventory, not a full OpenAPI export. DTO schemas, response contracts, service predicates, nested routes, global guards and downstream integrations still need tracing.
- Route counts and names should be regenerated if the NestJS controllers change.
- A route is not considered ported until a matching Hono route, service/repository implementation, policy tests and staging end-to-end coverage exist.


## Worker route status correction — 2026-12-07

The route inventory above was initially written before the recent auth route work. The current mounted route list is authoritative for this revision:

| Worker route | Status | Implementation boundary |
|---|---|---|
| GET /health | Mounted prototype health | Does not establish dependency readiness |
| GET /auth/me | Mounted partial port | Canonical application JWT + D1 user lookup |
| PATCH /auth/me | Mounted partial port | Authenticated profile update |
| POST /auth/logout | Mounted partial port | Revokes canonical user's refresh sessions |
| POST /auth/change-password | Mounted partial port | bcrypt verification; D1 password/session batch |
| POST /auth/reset-password | Mounted partial port | SHA-256 token digest; D1 reset repository |\n| POST /auth/refresh | Mounted partial port | HS256 refresh JWT; bcrypt session match; conditional D1 CAS rotation |
| POST /auth/forgot-password | Not mounted | Handler and D1 repository exist; mail sender not configured |
| /db/* | Diagnostic only | Must return 404 unless PROTOTYPE_TEST_MODE=true |

Do not count the remaining NestJS Auth routes (email OTP request/verify, phone OTP login, register, password login, Firebase login, refresh, profile photo) as ported. User and Property business APIs also remain unported as live Hono application routes. Diagnostic probes and schema migrations do not count as customer-facing endpoint parity.


## Refresh-token rotation implementation — 2026-12-07

The Worker now has a mounted `POST /auth/refresh` route. It preserves the NestJS token contract (HS256; 15-minute access JWT; seven-day refresh JWT), verifies refresh tokens with the refresh secret, resolves the subject against the canonical active/non-deleted D1 user, matches the presented token against the user's unexpired bcrypt-backed refresh-session rows, and conditionally replaces only the exact matched row. New credentials are withheld until the D1 compare-and-swap reports exactly one changed row.

The Worker route uses the current database email when minting replacement credentials. A losing concurrent refresh receives an unauthorized response and no replacement pair. A D1 write error is allowed to propagate; it is not blindly retried and no replacement credentials are returned on an ambiguous outcome.

This is still a partial port pending route-level tests, local-D1 CAS integration coverage, rate-limit parity (NestJS currently applies 20 requests per minute), staging tests against the Flutter client, and operational configuration review. It does not port registration/login/OTP/Firebase login, and it does not authorize production cutover.


## Refresh route test coverage — 2026-12-07

Added a guarded Hono route-contract probe for `POST /auth/refresh` and CI assertions. It verifies the successful token-pair response, canonical D1 identity/email passed to token preparation, exact replacement hash passed to the CAS callback, invalid JWT rejection, strict input validation, losing-CAS unauthorized response with no credentials, and fail-closed propagation of a session lookup database failure. The existing local-D1 CAS probe separately exercises same-token concurrency, replay, independent sessions, expiry/account eligibility, logout ordering, and password-revocation ordering.

These are prototype/synthetic and isolated local-D1 checks; they are not production or staging acceptance. The route still needs rate-limit parity (NestJS limit 20/minute), runtime-secret configuration, full client integration, and end-to-end staging acceptance.


## Password login port — 2026-12-07

Added a Worker-compatible password-login handler and canonical D1 repository adapter, plus a guarded synthetic route-contract probe and CI assertions.

Compatibility covered by the handler:
- Accepts the existing `login` identifier as email or phone; trims the identifier and lowercases email only.
- Enforces the NestJS DTO's 6–128 character password boundary and rejects unknown fields.
- Rejects unknown users, inactive accounts, and invalid passwords using the existing API error envelope.
- Creates no session until credentials are valid.
- Uses canonical User fields and creates a bcrypt-cost-10 refresh-token hash in the canonical `RefreshToken` table; returns only the expected safe user fields and JWT pair.

The new D1 adapter is implemented but the public `POST /auth/login` route is not mounted yet. Before mounting, add and verify persistent per-IP throttling matching NestJS (10 requests/minute), exercise the repository against isolated local D1 canonical User/RefreshToken rows, and confirm JWT/refresh-session contract parity. Existing email OTP registration and Firebase phone OTP login remain separate, not replaced by this password-login slice. No mail provider or OTP route has been switched.


## Authentication rate-limit foundation (2026-12-07)

- Added migration `0020_create_auth_rate_limit.sql` for persistent D1 fixed-window counters.
- Added a reusable atomic `INSERT .. ON CONFLICT .. RETURNING` limiter with a 10-request / 60-second policy, matching the current NestJS password-login limit.
- The storage key is SHA-256(route + trusted client IP); raw client IP values are not persisted. The future route integration must use Cloudflare's `CF-Connecting-IP` header only and must not trust caller-supplied `X-Forwarded-For`.
- D1 storage errors propagate so a future route wrapper can fail closed (503) rather than silently bypass throttling. The result includes a bounded retry-after value for HTTP response headers.
- Added synthetic coverage for the first/tenth/eleventh requests, IP and route isolation, window expiry, privacy, and storage failure.
- Added a local-D1 integration probe for the actual SQLite upsert/returning behavior and CI assertions. Diagnostic probes remain behind `PROTOTYPE_TEST_MODE` and are checked as 404 in a normal Worker start.
- The limiter is now mounted on the prototype `POST /auth/login` route, before password verification. It trusts only `CF-Connecting-IP`, returns 429 with `Retry-After` after ten requests in the window, and fails closed with 503 when the trusted IP or D1 counter is unavailable. The public response user projection matches the NestJS login contract (id, fullName, email, phone, role).


### Canonical D1 password-login repository integration (2026-12-07)

- Added a local-D1 integration fixture for the canonical `User` and `RefreshToken` tables.
- It creates a uniquely identified fixture user, verifies exact email and phone lookup, checks boolean normalization and password-hash retrieval for the password verifier, and removes the user with FK-cascade cleanup.
- It invokes the actual D1 repository session creator using isolated test secrets, then verifies access/refresh JWT shape, safe user projection, persisted refresh session, bcrypt cost-10 hash verification (not raw token storage), creation timestamp, and seven-day expiry.
- CI runs this probe only against its migrated local D1 database. The diagnostic endpoint remains unavailable unless `PROTOTYPE_TEST_MODE=true`.
- The prototype `POST /auth/login` is now mounted with the D1 limiter and canonical D1 repository. The local-D1 integration probe exercises the actual HTTP handler for normalized email login, phone login, wrong-password rejection, safe NestJS-compatible response fields, and refresh-session creation only on successful credentials. Synthetic middleware tests separately cover the 11th request, `Retry-After`, missing trusted IP, and D1 failure. These tests are queued/running in CI and are not yet a production acceptance sign-off. The route is prototype code only; no production deployment or API/DNS cutover has occurred.


### Public password login and refresh throttling update (2026-12-07)

- Mounted `POST /auth/login` using the D1 canonical User/RefreshToken repository behind the persistent D1 rate-limit middleware (10 requests per 60 seconds per route/IP).
- The HTTP response user projection now matches the NestJS login contract: `id`, `fullName`, `email`, `phone`, and `role` only. It does not expose `passwordHash`, `isActive`, or `photoUrl`.
- The local-D1 integration probe now exercises email and phone login through the Hono handler, verifies invalid-password rejection, response shape, and that failed login does not create a refresh session.
- Mounted the same persistent limiter on `POST /auth/refresh` with the existing NestJS policy of 20 requests per minute; route-specific limits are supported by the reusable middleware.
- Synthetic tests cover both the 10/minute login and 20/minute refresh thresholds, trusted-IP absence, D1 outage fail-closed behavior, and Retry-After.
- CI was triggered for these changes; the latest Worker prototype run has not yet reported a completed result. This is branch-only prototype work; no production deployment or data migration occurred.


### Email OTP registration port (2026-12-07)

- Added a provider-neutral Hono handler for `POST /auth/register/email-otp/request` and `POST /auth/register/email-otp/verify`; neither route is publicly mounted yet.
- Request handler normalizes email, rejects an existing account, generates a cryptographically secure uniformly distributed six-digit code, stores only a bcrypt cost-10 hash, and applies the existing 10-minute expiry.
- Verification handler enforces six-digit input, increments failed attempts, atomically consumes a valid challenge, rejects expired/replayed challenges, and returns an HS256 verification JWT with the exact NestJS claims (`type: SIGNUP_EMAIL`, normalized email, 10-minute expiry).
- Added a D1 adapter for the canonical `AuthOtpChallenge` table and local-D1 integration coverage for email lookup, challenge persistence, bcrypt verification, attempt updates, consumption, and expiry.
- Extended the reusable D1 rate limiter to configurable windows and added the NestJS limits: request 3 per 10 minutes; verify 5 per 10 minutes.
- Added synthetic probes, local-D1 CI assertions, and checks that diagnostics return 404 when `PROTOTYPE_TEST_MODE` is not enabled.
- **Public route mounting is intentionally blocked** until a Workers-compatible email delivery provider is selected and configured. The existing NestJS Nodemailer SMTP transport cannot be assumed to run unchanged in Workers. The sender remains an explicit adapter; no OTP is issued to the user until delivery is operational.
- Registration itself and Firebase phone-OTP login remain separate follow-up ports. No switch to Google-only authentication is being made.


### Verified registration port (2026-12-07)

- Added a D1 repository for canonical `User` creation and persisted refresh-session creation. Passwords are bcrypt cost 10; role is explicitly `USER`; refresh tokens are stored only as bcrypt hashes with the existing seven-day expiry contract.
- Added a provider-injected Hono handler matching NestJS `POST /auth/register`: it verifies the short-lived HS256 `SIGNUP_EMAIL` proof against `JWT_ACCESS_SECRET`, binds proof to the normalized email, optionally requires and verifies a Firebase phone ID token, compares its signed `phone_number` claim to the submitted number after the NestJS India-number normalization, rejects duplicate email/phone, and returns the existing registration response contract.
- Extended the Firebase token verifier's identity projection to expose the signed `phone_number` claim after signature, issuer, audience, and time validation.
- Added synthetic handler tests for invalid/expired/email-mismatched proof, missing or mismatched Firebase phone proof, duplicate email/phone, role tampering, and session creation only after successful proof checks.
- Added local-D1 integration coverage for canonical User insertion, bcrypt password storage, USER/active defaults, unique email/phone lookup, and seven-day hashed refresh-session persistence. CI now runs both probes and verifies their diagnostic routes are unavailable without prototype test mode.
- **Neither email OTP nor verified registration is publicly mounted yet.** Email OTP delivery still requires a selected Workers-compatible mail provider. The phone verifier is implemented using the existing strict Firebase Secure Token JWKS verifier, but must be exercised in staging with real Firebase test accounts before enabling the route.
- Firebase phone-OTP login remains a separate pending endpoint; this change does not replace the existing authentication system with Google-only login.


### Firebase phone-OTP login port (2026-12-07)

- Mounted `POST /auth/login/phone-otp` on the Worker prototype.
- Verifies the Firebase Secure Token JWT against Google's RS256 JWKS with issuer, audience, subject, expiry, issued-at and authentication-time checks; the phone number is accepted only from the signed `phone_number` claim.
- Resolves the verified phone against the canonical D1 `User` table using the same candidate formats as NestJS: normalized E.164, all digits, and last ten digits. Inactive accounts are excluded.
- Creates the existing RentItEase access/refresh token pair and persists only the bcrypt-hashed refresh token with the seven-day expiry.
- Applies the NestJS route limit of 10 requests per minute using the shared persistent D1 limiter. Diagnostics remain disabled unless `PROTOTYPE_TEST_MODE=true`.
- Added synthetic route tests, an RSA/JWKS verifier probe, local-D1 lookup/session integration tests, and CI checks that all diagnostic endpoints return 404 in normal Worker mode.
- The Firebase project ID must be configured as the Worker `FIREBASE_PROJECT_ID` variable before this route can authenticate real Firebase tokens. No production secret or identity configuration has been changed.


### Firebase Google login compatibility port (2026-12-07)

- Mounted the existing optional `POST /auth/firebase-login` route; this does not make Google the only login method.
- The Firebase Secure Token verifier now exposes the signed `firebase.sign_in_provider`, verified email, display name, and picture claims after signature, issuer, audience, and time validation.
- The Hono handler accepts only `google.com` provider tokens with a verified email. It resolves immutable Firebase UID first, supports a one-time case-insensitive email link for a legacy account using a conditional `firebaseUid IS NULL` update, rejects ambiguous email matches and conflicting UID ownership, and only creates a new account when `createAccount: true`.
- D1 repository creates the canonical USER account with Firebase UID and issues the existing RentItEase token pair with a bcrypt-hashed refresh session. Inactive and soft-deleted users are rejected. Existing password and phone OTP login remain available.
- The route is rate limited at 10/minute. Added synthetic tests for provider rejection, verified-email requirement, UID login, legacy account linking, ambiguity/conflict handling, and explicit account creation; local-D1 probes cover UID lookup, case-insensitive email lookup, conditional linking, unique UID ownership, account creation, and refresh-session persistence.
- CI checks the probes and confirms diagnostics are 404 when prototype test mode is off. Real Firebase Google-token staging acceptance and production configuration remain pending.


## Owner request lifecycle port — 2026-12-07

The first Users module slice is now mounted in the Worker:

| Method | Worker route | Status | Policy preserved |
|---|---|---|---|
| PATCH | `/users/request-owner` | Mounted prototype route | Canonical authenticated user only; USER role only; duplicate PENDING rejected; rejected requests may be resubmitted |
| GET | `/users/owner-requests` | Mounted prototype route | ADMIN role only; returns pending requests ordered oldest first |
| PATCH | `/users/:id/owner-request/reject` | Mounted prototype route | ADMIN role only; only PENDING requests can be rejected; writes append-only `OWNER_REQUEST_REJECT` audit evidence |

Important capability rule: the NestJS service deliberately refuses direct owner approval. The Worker preserves that rule: owner access is not granted by the owner-request endpoint; an admin must approve a submitted property before the owner capability transition. No approval endpoint is added here.

The handlers use the canonical D1-backed application JWT principal and role middleware, not caller-supplied IDs or JWT role claims. Admin audit context uses Cloudflare's `CF-Connecting-IP` and the user-agent; it does not trust `X-Forwarded-For`. Synthetic route probes cover request lifecycle, duplicate requests, rejected-request retry, role denial, admin rejection, audit evidence, and diagnostic-route isolation. These are prototype checks, not staging acceptance.


## Property draft creation port — 2026-12-07

The Worker now mounts `POST /properties` as a partial application port.

- Authentication is required; identity and role are resolved from the canonical D1-backed application JWT middleware.
- Only `USER` and `OWNER` roles may create drafts. The owner ID is derived from the authenticated principal; caller-supplied owner IDs and lifecycle/publication fields are rejected as unknown fields.
- New records are created with `isAvailable=false`, `isVerified=false`, and `lifecycleStatus=DRAFT`. Draft creation does not grant owner capability or publish a listing.
- The input validator covers the six transaction categories (`RENT`, `LEASE`, `SALE`, `SITE_RENT`, `SITE_LEASE`, `SITE_SALE`), required sale asking price, lease term, site land area/unit, site rental price, category-specific contradictory fields, daily rent, and bounded amenity IDs.
- The Prisma D1 write creates the property and nested amenity links, returning owner, amenity, review and image relations in the same broad shape as NestJS.

The guarded synthetic route probe checks draft defaults, all six categories, contradictory-field rejection, required sale/site fields and caller control of owner/publication state. Normal Worker mode must return 404 for the diagnostic route.

**Not yet ported:** property submission and terms acceptance, edits, delete, amenity update, my-properties, public discovery/home/nearby/detail, views/contact eligibility, AI suggestions, and private R2 media URL resolution. This is not full Properties parity or staging acceptance. In particular, media must remain private in R2 and signed only after the corresponding access check.


## Property submission and terms acceptance port — 2026-12-07

The Worker now mounts `POST /properties/:id/submit` alongside draft creation.

- Requires canonical JWT identity and USER/OWNER role; ADMIN cannot submit through this owner route.
- Requires an exact JSON body containing only `accepted: true`.
- Confirms the property exists, belongs to the authenticated user, and is still in `DRAFT`.
- Requires at least one property image before submission.
- Records `PropertyTermsAcceptance` at terms version `1.0` and updates the property to `SUBMITTED`, `isVerified=false`, `isAvailable=false` in one Prisma transaction batch.
- The submission handler does not grant OWNER role or make the property public.

Synthetic coverage checks accepted terms/version, photo requirement, rejection of unknown fields, non-owner access, repeat submission, missing property and ADMIN denial. The CI probe checks the diagnostic endpoint is inaccessible in normal Worker mode.

**Still outstanding:** admin property review/approval and audit/notification parity; owner capability grant must remain tied to successful property approval. The R2 upload pipeline and private image authorization must be implemented before production use. No production deploy or data migration is part of this slice.


## Admin property approval port — 2026-12-07

The Worker prototype now mounts `PATCH /admin/properties/:id/approve` behind the canonical application JWT middleware and the ADMIN role gate.

- Only a canonical ADMIN principal can invoke the route; the role is loaded from D1 rather than trusted from JWT claims.
- Only an unverified property in `SUBMITTED` lifecycle can be approved. Missing, already-approved, draft, and other non-submitted records are rejected.
- The owner account must exist, be active, and not be soft-deleted.
- Approval atomically transitions the property to `PUBLISHED`, `isVerified=true`, and `isAvailable=true`; it promotes a non-admin owner account to `OWNER` and sets owner request status to `APPROVED`.
- The same D1-backed Prisma transaction writes `PROPERTY_APPROVE` audit evidence and, when owner capability changes, `USER_ROLE_PROMOTION` audit evidence. Audit context uses `CF-Connecting-IP` and user-agent, not untrusted `X-Forwarded-For`.
- The synthetic route tests cover successful publication and owner promotion, duplicate approval rejection, non-admin denial, and missing-property rejection. CI also verifies that the diagnostic test endpoint is 404 in normal Worker mode.

This approval slice intentionally does not yet invoke the optional social-media reel preparation side effect. The production NestJS service calls that after the approval transaction when `approveForSocialMedia=true`; the Worker must port that behavior only after its R2/Remotion/YouTube pipeline is ready. No production deployment, data migration, or cutover occurred.


## Admin property review listing — 2026-12-07

The Worker prototype now mounts `GET /admin/properties` behind the canonical JWT and ADMIN role middleware. It mirrors the NestJS admin list shape: property summary, owner identity, verification/availability/lifecycle state, primary image, and favorite/visit/review counts. Pending `SUBMITTED` records remain visible to admins while unavailable and unverified. A synthetic test covers visibility and non-admin denial; CI checks the test endpoint is hidden in normal mode.

The existing NestJS properties service does not currently expose a dedicated property-rejection endpoint or a `REJECTED` lifecycle state. Its owner-edit path resets non-admin edits to `DRAFT`, clears verification/availability, and requires a fresh submission and review. The Worker migration will preserve this established correction-and-resubmit lifecycle rather than invent a new rejection state or endpoint.


## Owner/admin property edit port — 2026-12-07

The Worker prototype now mounts authenticated `PATCH /properties/:id` using the canonical application identity.

- Owners can edit only their own property; admins can edit any property.
- Owner edits always clear verification and availability and return lifecycle state to `DRAFT`, requiring a fresh submission and admin review.
- An owner cannot set `isAvailable=true`; only an admin can change availability, and only for an already-verified property.
- Amenity updates replace the property-amenity relation set in the same Prisma property update.
- Category changes validate the new category's required sale/lease/site fields and clear category-specific fields that no longer apply.
- Synthetic tests cover owner reset, cross-owner denial, owner publication denial, unknown-field rejection, admin preservation of approval state, and amenity replacement. CI probes the test endpoint and verifies it is hidden in normal Worker mode.

This is a compatibility slice, not full NestJS DTO parity: the Worker validator must continue to be expanded against all DTO constraints and integration behavior before staging acceptance. Property deletion, amenity-only update, owner listing, public reads, contact eligibility, and private R2 media remain outstanding. No production deploy or data migration occurred.


## Owner property listing port — 2026-12-07

The Worker prototype now mounts authenticated `GET /properties/my-properties`, scoped to the canonical authenticated user ID and ordered newest-first. It returns the owner's property records with owner details, ordered image metadata, amenities, favorites, reviews, and the NestJS-compatible average-rating/review-count summary.

Security boundary: this endpoint deliberately strips legacy `imageUrl`, storage `publicId`, and private `surveyReference` values. It does not return a permanent public media URL or expose an R2 object key. Short-lived image URLs will be added only after the private R2 authorization/signing path is implemented.

Synthetic coverage checks canonical owner scoping, returned listing count, review aggregation, private survey-reference removal, and legacy media URL/key withholding. CI verifies the test-only probe is inaccessible in normal Worker mode. Property deletion, dedicated amenity update, public discovery/detail, and media signing remain outstanding.


## Property deletion port — 2026-12-07

The Worker prototype now mounts authenticated `DELETE /properties/:id`. The owner may delete their own property and ADMIN may delete any property; unrelated users are denied and missing properties return not found. The Prisma D1 delete relies on the schema's cascading relational cleanup and preserves the NestJS response contract.

Media cleanup is intentionally not copied from the old NestJS Firebase/GCS path. This migration is R2-only for property media: the Worker deletes the property/database references first and does not issue Firebase/GCS deletion calls or delete an R2 object before an R2 inventory/reference-safe cleanup workflow exists. R2 orphan reconciliation remains outstanding.

Synthetic tests cover owner deletion, cross-owner denial, admin deletion, and missing-property handling. CI probes the test endpoint and verifies it is hidden in normal Worker mode. No production data or media was modified.


## Property deletion and dedicated amenity update ports — 2026-12-07

The Worker now mounts:
- `DELETE /properties/:id`: owner or ADMIN may delete; unrelated users are denied. The database property and cascading relational references are removed first. No legacy Firebase/GCS cleanup is called; R2 orphan cleanup awaits a safe reference-aware reconciliation workflow.
- `POST /properties/:id/amenities`: only the property owner may replace amenities, matching NestJS authorization. The payload requires a non-empty array of strings; duplicate IDs are de-duplicated, and relation replacement is executed as a Prisma D1 transaction batch.

Synthetic tests cover deletion authorization and missing records, plus amenity owner-only access, deduplication, empty-array rejection and strict payload shape. CI includes both probes and verifies their test-only endpoints are 404 in normal Worker mode.


## Property visit lifecycle schema and transition routes — 2026-12-07

The Worker D1 prototype now has the canonical `PropertyVisit` and `PropertyEnquiry` tables, with Prisma models, foreign keys, status CHECK constraints, and supporting indexes. The parity manifest now distinguishes direct Property dependants already created by Worker migrations from models still pending migration.

The visit transition routes are mounted behind canonical application JWT identity:
- `PATCH /property-visits/:id/approve` — owner/admin, PENDING to APPROVED
- `PATCH /property-visits/:id/reject` — owner/admin, PENDING to REJECTED
- `PATCH /property-visits/:id/complete` — owner/admin, APPROVED to COMPLETED
- `PATCH /property-visits/:id/cancel` — tenant, owner, or admin; terminal states cannot be cancelled

Transitions use conditional D1 updates to prevent stale concurrent writes. The synthetic route suite covers authorization, allowed transitions, terminal-state protection, missing records, and update races. The Worker also mounts `POST /property-visits`, tenant/admin `GET /property-visits`, owner-scoped `GET /property-visits/owner`, participant-scoped `GET /property-visits/:id`, `PATCH /property-visits/:id` for PENDING visits, and participant-authorized `DELETE /property-visits/:id`. Booking validation, the 50/hour account guard, and the partial unique active-slot index are included. Synthetic tests and normal-mode diagnostic isolation are in CI. The Property Enquiry API now mounts `POST /property-enquiries`, `GET /property-enquiries/mine`, `GET /property-enquiries/owner`, and `PATCH /property-enquiries/:id/status`, matching the NestJS service's marketplace feature flag, sale/site-sale/lease eligibility, self-enquiry rejection, message length, sender/owner/admin scopes, and OPEN/CONTACTED/CLOSED statuses. POST is limited to five requests per minute. Synthetic tests and normal-mode diagnostic isolation are in CI. Visit/enquiry notification delivery remains pending. No production deployment or data migration occurred.


## In-app notifications and D1 push outbox — 2026-12-07

The Worker mounts the authenticated NestJS-compatible in-app notification routes: `GET /notifications` (page/limit, max 100), `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`, and `DELETE /notifications/:id`. Every query and mutation is scoped to the canonical JWT user; notifications belonging to another user are concealed as not found. Synthetic tests cover pagination, unread counts, ownership, marking, and deletion.

D1 migration `0024_create_notification_outbox.sql` and matching Prisma models now represent `NotificationOutbox` and `NotificationOutboxDelivery`. The local D1 integration probe validates pending defaults, payload JSON, idempotency uniqueness, per-device uniqueness, status checks, and cascading cleanup. The Worker also mounts authenticated `POST /push-notifications/register` and `DELETE /push-notifications/unregister`, preserving unique-token upsert/ownership transfer and caller-scoped unregister semantics. Synthetic CI covers input validation and token ownership. Visit request creation and visit status transitions now enqueue the in-app `Notification` plus a delayed `NotificationOutbox` event using one D1 batch. Enqueue is best-effort after the business operation, matching NestJS failure isolation. Property Enquiries have no notification side effect in the current NestJS service. The FCM delivery/retry worker remains pending. No production deployment or data migration occurred.
