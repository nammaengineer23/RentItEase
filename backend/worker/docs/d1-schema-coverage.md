# D1 schema coverage and parity status

**Status: incomplete prototype schema. Not production-ready and not a complete PostgreSQL-to-D1 migration.**

This inventory compares `backend/worker/prisma/schema.prisma` with the canonical
`backend/prisma/schema.prisma` on the migration branch. It is a structural
model/enum-name comparison; it does not certify field-level, index, constraint,
relation, cascade, precision, or query parity.

## Current structural coverage

- PostgreSQL schema: 40 models and 24 enums.
- Worker schema: 27 models and 14 enums.
- The Worker schema contains 10 explicitly isolated compatibility/probe models
  (WorkerProbe, OtpCodeUserProbe/OtpCodeProbe, UserScalarProbe, TokenUserProbe,
  RefreshTokenProbe/PasswordResetTokenProbe, and AuthPortUserProbe/
  AuthPortRefreshTokenProbe/AuthPortPasswordResetTokenProbe).
- The remaining 17 Worker models are canonical application model slices.
- The Worker schema intentionally has not yet implemented 23 PostgreSQL models
  listed below. Do not infer that an endpoint or repository exists merely because
  a model is present in the Prisma schema.

## PostgreSQL models not yet represented in the Worker schema

- NotificationOutbox
- NotificationOutboxDelivery
- SocialMarketingConsent
- SocialMediaPost
- SocialMediaAuditEvent
- SocialMediaSetting
- Favorite
- Review
- PropertyVisit
- Booking
- Invoice
- MembershipPlan
- Membership
- PremiumListing
- Lease
- RazorpayWebhookEvent
- Payment
- Conversation
- Message
- SocialCampaign
- SocialAccountConnection
- SocialAnalyticsSnapshot
- PropertyEnquiry

The corresponding PostgreSQL enum types not yet represented are:

- SocialPlatform
- SocialPostStatus
- InvoiceStatus
- PremiumListingStatus
- PaymentStatus
- PropertyStatus
- VisitStatus
- MessageType
- BookingStatus
- LeaseStatus
- MembershipPlanCode
- MembershipStatus
- SocialCampaignStatus
- PropertyEnquiryStatus

## Important intentional representation differences

The Worker Property slice uses integer paise fields (`pricePaise`,
`askingPricePaise`, `dailyRentPaise`, `securityDepositPaise`) rather than
PostgreSQL Decimal columns. It uses integer microdegree coordinates rather than
PostgreSQL Decimal latitude/longitude. The Worker PropertyImage stores a private
R2 `objectKey` rather than PostgreSQL's legacy `imageUrl` / `publicId`
fields. These are proposed migration-domain mappings, not transparent Prisma
schema parity. Every conversion, range, rounding rule, API serialization, and
legacy-data migration needs separate acceptance tests before cutover.

## Required completion gates

1. Add every missing model and enum only alongside an approved domain mapping,
   migration, FK/index/unique/check constraints, and representative D1 tests.
2. Compare each canonical model field-by-field, including nullability, defaults,
   unique constraints, indexes, relation cardinality, FK actions, and timestamp
   semantics. Explicitly document intentional differences.
3. Verify each migration against a clean local D1 database and test forward
   application; define a reviewed rollback/recovery strategy (D1 migrations are
   not assumed reversible).
4. Add behavioral tests for every model's real repository operations, not only
   schema creation or Prisma client generation.
5. Complete the transaction/multi-write inventory and acceptance tests before
   porting high-risk aggregates such as bookings, payments, invoices, leases,
   notification outbox, and social publishing.
6. Keep all D1 work local/synthetic until staging resources, data strategy,
   credentials, and API compatibility are explicitly approved. Do not run these
   prototype migrations against production or the existing PostgreSQL database.

## Scope boundary

This is a documentation-only coverage record. It does not add missing models,
change PostgreSQL, provision D1/R2, create credentials, deploy a Worker, or
switch API traffic.
