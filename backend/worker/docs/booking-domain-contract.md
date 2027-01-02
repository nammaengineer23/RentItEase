# Worker Booking domain contract (planning only)

**Status:** contract and dependency plan only. This document does not add Prisma models, SQL migrations, route handlers, or alter data.

**Source baseline:** legacy NestJS/Prisma implementation on `integration/worker-d1-assets-mainline` at `1cc67784c551f5daa7845973ec870e6f01b8425d`; current Worker schema on the same ref.

## Scope

Port only the rental Booking domain. Do not include Payment, Lease, Invoice, memberships, or contractual document workflows in this slice. Keep the existing legacy login/auth behavior. The Worker must continue using authenticated application-user context and D1 repositories; do not introduce production or remote database operations.

## Legacy API contract

| Method and path | Auth | Contract |
|---|---|---|
| POST `/bookings` | Required | Create booking from `visitId`; optional string `notes`. |
| GET `/bookings/tenant` | Required | Return current tenant's bookings, newest first; include property/owner primary image and visit. |
| GET `/bookings/owner` | Required | Return bookings for properties owned by current user, newest first; include property primary image, tenant contact summary and visit. |
| GET `/bookings/:id` | Required | Return one booking only to tenant, property owner, or admin; legacy service's optional-user signature must not make this route public because controller guard is required. |
| PATCH `/bookings/:id/approve` | Required | Property owner or admin; PENDING -> APPROVED. |
| PATCH `/bookings/:id/reject` | Required | Property owner or admin; PENDING -> REJECTED; release active-property reservation and restore property availability conditionally. |
| PATCH `/bookings/:id/payment-pending` | Required | Tenant or admin; APPROVED -> PAYMENT_PENDING. |
| PATCH `/bookings/:id/cancel` | Required | Tenant, property owner, or admin; only PENDING, APPROVED, PAYMENT_PENDING; release active-property reservation and restore property availability conditionally. |
| PATCH `/bookings/:id/complete` | Required | Property owner or admin; PAID -> COMPLETED; release active-property reservation and restore property availability conditionally. |

Response envelopes should preserve `{success, message?, data}` for mutations/detail and `{success, total, bookings}` for tenant/owner lists unless a deliberate compatibility change is documented and tested.

## Create eligibility and atomicity

A booking can be created only when all conditions hold:

1. Referenced PropertyVisit exists and belongs to the authenticated tenant.
2. Visit status is APPROVED and its visit date is still in the future.
3. Property transaction type is RENT; sale, lease, and site categories must use their enquiry flow, not rental booking/payment.
4. Tenant role is USER or OWNER; admins are not eligible tenants under current legacy logic.
5. Tenant is not the property's owner.
6. Property is verified and available.
7. Visit has no existing booking.
8. Tenant has no existing active booking for this property in PENDING, APPROVED, PAYMENT_PENDING, or PAID.

Creation must be one atomic transaction: insert booking and conditionally transition the property from PUBLISHED + available to BOOKED + unavailable. If the conditional property transition fails, roll back the booking. Translate unique conflicts and serialization/concurrency conflicts into stable retryable client errors; never leave a booking row without its property reservation or vice versa.

## State machine

| Current | Allowed next states |
|---|---|
| PENDING | APPROVED, REJECTED, CANCELLED |
| APPROVED | PAYMENT_PENDING, CANCELLED |
| PAYMENT_PENDING | PAID, CANCELLED |
| PAID | COMPLETED |
| REJECTED | none |
| CANCELLED | none |
| COMPLETED | none |

Only the payment verification/webhook domain may set PAID. The Booking route must not accept arbitrary caller-supplied status values. Every transition must use a conditional update matching the expected current state; concurrent transitions must not overwrite one another.

## Minimum persistence contract

Legacy Booking fields:
- `id` (cuid string)
- `propertyId`, `tenantId`, `visitId`
- `activePropertyKey` (nullable unique reservation key; populated while booking is active and cleared on reject/cancel/complete)
- `paymentOrderCreationKey` (nullable unique; used by payment order creation coordination; payment-domain dependency, do not implement behavior in Booking-only slice)
- `paymentOrderCreationStartedAt` (nullable timestamp; same payment-domain dependency)
- `status` (BookingStatus)
- `monthlyRent`, `securityDeposit` (snapshots taken from property at booking creation)
- `bookingDate`, `approvedAt`, `cancelledAt`, `completedAt`
- `notes`, `createdAt`, `updatedAt`

Required relationships:
- Booking -> Property (legacy onDelete Cascade)
- Booking -> tenant User (legacy onDelete Cascade)
- Booking -> PropertyVisit (legacy onDelete Cascade)
- PropertyVisit -> optional Booking, unique Booking.visitId
- Booking -> optional Payment and optional Lease are future-domain relations; do not add placeholder models or dangling relations in this slice.

Required indexes/uniqueness:
- unique `visitId`
- nullable unique `activePropertyKey` (only one active rental reservation per property)
- nullable unique `paymentOrderCreationKey` (defer operational use to Payment domain)
- indexes `propertyId`, `tenantId`, `status`, `bookingDate`, `tenantId + createdAt`, `propertyId + status`.

## Critical D1 design decisions before schema implementation

1. **Money representation — resolved for the Worker contract:** the existing Worker Property model already stores `pricePaise`, `securityDepositPaise`, `askingPricePaise`, and `dailyRentPaise` as `BigInt`. Booking should snapshot `monthlyRentPaise BigInt` and `securityDepositPaise BigInt`, using the same integer-paise convention. Convert legacy Decimal values to paise only at a controlled import/compatibility boundary with exact decimal parsing; never route through JavaScript floating-point arithmetic. Validate Prisma D1 BigInt read/write and JSON serialization in disposable local D1 before shipping.
2. **Nullable unique semantics:** test SQLite/D1 multiple-NULL behavior and the active-property reservation invariant. Test concurrent inserts and release on every terminal transition.
3. **Delete/retention policy — unresolved implementation blocker:** legacy cascade paths can erase booking evidence when User, Property, or Visit is deleted. Do not reproduce those cascades. The Booking schema must not be finalized until product/legal owners choose retention behavior. A conservative `Restrict`/soft-delete approach can be evaluated, but do not silently select it as policy. No physical-delete executor or account-deletion behavior is in this slice.
4. **Property state coupling:** booking create/release updates must be transactional with Booking status. Restore availability only when the property is still in the expected BOOKED lifecycle state; do not overwrite a newer moderation or lifecycle decision.
5. **Worker schema baseline:** the current Worker Prisma schema is still a probe/partial application schema, not a complete D1 app schema. Do not bolt Booking relations onto its minimal User/Property fixtures. First confirm the full application graph and generated migration plan.
6. **No payment side effects:** Booking-only port does not call Razorpay, create Payment records, set PAID, or create leases. Payment-order idempotency fields are recorded as a later dependency.

## Endpoint implementation checklist

- [ ] Add BookingStatus enum with exact legacy states.
- [ ] Add Booking model and reciprocal relations only after full User/Property/Visit relation graph is designed.
- [ ] Add local D1 migration generated from reviewed Prisma schema; inspect SQL manually.
- [ ] Add repository interface with conditional state-transition and atomic create/release operations.
- [ ] Implement all nine endpoints above with auth and ownership checks.
- [ ] Preserve RENT-only eligibility and property verified/available checks.
- [ ] Preserve list ordering, response envelopes and selected relation payloads.
- [ ] Implement transition matrix and ensure PAID cannot be set by Booking API.
- [ ] Add tests for tenant/owner/admin boundaries, cross-tenant access, wrong property owner, self-booking, unverified/unavailable/non-RENT property, unapproved/expired visit, duplicate visit, duplicate active booking, every valid/invalid transition, concurrency races, transaction rollback, and terminal reservation release.
- [ ] Add D1 tests for indexes, FK behavior, nullable unique fields, timestamps, and money round trips.
- [ ] Run only disposable local D1 validation; no remote staging or production changes.

## Explicitly deferred

- Razorpay order creation, payment verification, webhook signatures/deduplication, Payment model and paid transition.
- Lease creation, lease lifecycle and contractual retention.
- Invoice and financial records.
- Account deletion and destructive cleanup.
- Review eligibility via completed Booking until Booking is implemented and verified.

## Safety boundary

No Neon writes, remote D1 provisioning/migrations, production database changes, Cloudflare deployment, R2 operations, Firebase mutations, payment gateway calls, social publishing, or data copy are authorized by this planning document.
