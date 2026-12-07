# First-wave Auth, Users and Properties port gap audit

**Branch:** `migration/cloudflare-workers-d1-prototype`  
**Scope:** Compare current NestJS Auth, Users and Properties service behavior with the Worker prototype.  
**Status:** Source audit only. No application API port is claimed.

## Executive result

The Worker currently provides reusable authentication verification/session primitives and D1/Prisma compatibility fixtures. It does not yet provide production application services or Hono routes for the NestJS Auth, Users or Properties controllers.

The canonical Worker Prisma schema contains a growing subset of real domain models, including User, Property, Amenity, PropertyAmenity, PropertyTermsAcceptance and PropertyImage, plus related notification/device/auth models. However, schema presence and synthetic route probes do not establish that the business workflows have been implemented.

## Auth service behavior that must be preserved

Source: `backend/src/modules/auth/auth.service.ts`.

The NestJS service currently implements:
- Signup email OTP request and verification, including normalization, expiry, attempt limits, one-time consumption and a short-lived signed verification proof.
- Verified registration, including optional Firebase phone-token proof and phone ownership checks.
- Password registration/login, bcrypt cost 10, and persisted refresh sessions.
- Firebase phone OTP login and Google Firebase login, including verified-email requirements, Google-provider restriction, UID-based account linking and concurrency protection.
- Refresh-token verification, canonical user/account-state checks, bcrypt-backed stored-token matching and conditional one-time session rotation.
- Logout/session revocation.
- Forgot/reset password, including hashed reset-token storage, expiry, atomic token consumption/password update/session revocation.
- Authenticated profile read/update/photo operations.
- Password change with old-password verification and refresh-session revocation.

Worker building blocks already present:
- Firebase ID-token signature/claim verification.
- Canonical Firebase user resolution and application JWT middleware.
- Refresh-session matching, rotation and CAS helpers.
- D1/Prisma auth schema fixtures and reset/revoke compatibility probes.
- R2 presigner helper.

Still missing for feature parity:
- Live Hono routes and DTO-equivalent input validation for every AuthController route.
- Production application service orchestration for registration, login, OTP, Firebase account linking, refresh, logout, password reset/change and profile operations.
- Mail/OTP integration and production-safe challenge issuance/consumption repositories.
- Production repository contracts and atomic D1 writes for change-password and remaining auth flows.
- Profile photo upload/ownership behavior using the intended private media architecture.
- Route-level rate limiting, App Check policy, consistent error/status/response contracts and Flutter integration tests.
- Explicit decision and tests for NestJS account-active/deleted eligibility differences across auth operations.

Important parity detail: the NestJS `validateUser` method itself does not enforce active/deleted state; route guard/strategy behavior must be traced separately. Worker middleware's canonical account resolver must not be treated as proof of complete NestJS guard parity without that comparison.

## Users service behavior that must be preserved

Source: `backend/src/modules/users/users.service.ts`.

- A USER can request owner access; repeated PENDING requests are rejected.
- Admins can list pending owner requests.
- Owner approval is deliberately rejected by this service: owner capability is granted only after an admin approves a submitted property.
- Rejection updates review state and records an admin audit event.
- Controller guards require JWT for self-service and JWT + ADMIN role for review/list routes.

Still missing:
- Hono routes and canonical-principal handling.
- D1 repository methods with safe conditional transitions under concurrent owner requests/reviews.
- Admin audit persistence and actor/target isolation.
- Tests for repeated requests, stale review attempts, non-admin access, cross-user operations and the property-approval-to-owner-role transition.
- A documented owner lifecycle state machine spanning Users and Properties, avoiding a second/contradictory owner approval path.

## Properties service behavior that must be preserved

Source: `backend/src/modules/properties/properties.service.ts`.

The service includes materially more behavior than basic CRUD:
- Six transaction types: RENT, LEASE, SALE, SITE_RENT, SITE_LEASE and SITE_SALE, with transaction-specific validation.
- Marketplace feature-flag gating and public-listing filters.
- Search and filters for location, property type, furnishing, beds/baths, parking, pets, availability, daily rent, price, area and amenities.
- Home-screen aggregation and nearby-property distance behavior.
- Public/private property visibility and owner/admin access.
- Owner contact eligibility based on membership.
- View recording and view eligibility rules.
- Similar-property discovery.
- Draft creation/update, owner/admin authorization and submission with required accepted terms version 1.0 and minimum image requirement.
- Amenity assignment with ownership checks.
- Property deletion with owner/admin checks.
- Media serialization and storage URL resolution.

Worker groundwork:
- Canonical Property/PropertyAmenity/PropertyTermsAcceptance/PropertyImage Prisma models and D1 parity/catalog checks.
- Synthetic Prisma model and schema constraint probes.
- R2 presigning helper.

Still missing:
- Live Hono route handlers for all PropertiesController operations.
- Production property application service and D1 repositories.
- Full parity for filter/query semantics, search, home, nearby, similarity and membership-gated contact.
- Property lifecycle transition enforcement and owner-role grant integration.
- Atomicity and concurrency design for submission, terms acceptance, image count and amenity updates.
- Private R2 upload/read/delete integration, owner/admin authorization, short-lived signed URLs and cleanup semantics.
- Route-level authorization, public visibility and optional-JWT behavior tests.
- Flutter staging tests for six property categories and the complete draft-to-approval lifecycle.

## Cross-cutting implementation requirements

Before the first production route is added:
1. Establish shared Hono validation, error mapping, request IDs, CORS/host policy, rate limiting and App Check middleware.
2. Establish canonical application principal and role/ownership policy helpers. Never accept a target user ID from a caller where the NestJS route uses the authenticated principal.
3. Define repository ports independent of Prisma query syntax, with D1 implementations and explicit affected-row semantics.
4. Keep transaction-critical operations in atomic D1 batches/transactions with concurrency tests. Do not claim Prisma interactive transaction parity from direct D1 fixture probes.
5. Add route tests covering success, validation, unauthenticated, forbidden, cross-user, missing resource, database failure and race cases.
6. Keep production database, Firebase and R2 untouched in prototype CI.

## Recommended implementation order

1. **Shared HTTP/auth foundation:** request validation, canonical principal, role checks, rate limits, App Check and error contract.
2. **Auth vertical slice:** start with `GET /auth/me` and `POST /auth/logout` only after their repository and guard semantics are proven; then port registration/login/OTP and password flows with isolated tests.
3. **Users vertical slice:** owner request, pending list, rejection/audit and property-approval-driven role grant.
4. **Properties vertical slice:** create/update draft, terms acceptance and submit; then public read/search and owner/admin workflows; then nearby/contact/analytics and media.
5. Run staging end-to-end tests against Flutter before marking any route complete.

## Explicit non-goals and safety boundary

This audit does not authorize deployment, production API cutover, production D1 provisioning/migration, remote Firebase identity changes, production R2 mutations, PostgreSQL retirement or data deletion. The existing production backend/database remain authoritative until staging acceptance, rollback readiness and explicit approval.
