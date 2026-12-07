# NestJS-to-Hono API migration inventory

**Branch:** `migration/cloudflare-workers-d1-prototype`  
**Purpose:** Establish a source-backed baseline for porting the existing NestJS backend to Cloudflare Workers/Hono.  
**Status:** Inventory baseline only; no production endpoint parity is claimed.

## Executive finding

The current Worker entry point is still a prototype. Its only non-diagnostic application route is `GET /health`. The `/db/*` routes are diagnostics and synthetic compatibility probes, protected by `PROTOTYPE_TEST_MODE`; they are not customer-facing application APIs.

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
| Property Visits | visits and enquiries | Not ported |
| Notifications | in-app notifications | Not ported |
| Reviews | property reviews | Not ported |
| Settings | user settings | Not ported |
| Owner Dashboard | owner dashboard | Not ported |
| Chat | chat operations | Not ported |
| Lease | lease operations | Not ported |
| Payments | payment operations | Not ported |
| Push Notifications | device/push notification operations | Not ported |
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

### Application route
- `GET /health`: prototype Worker health response. It does not prove D1, Firebase, R2, mail, payment or application readiness.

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
