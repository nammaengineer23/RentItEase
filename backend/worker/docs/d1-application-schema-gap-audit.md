# D1 application schema gap audit

**Status:** inventory and planning only. No application schema or migration is created by this audit.

## Scope

Compared `backend/worker/prisma/schema.prisma` with the authoritative `backend/prisma/schema.prisma` on the migration branch. The Worker schema remains a collection of isolated compatibility and probe fixtures. It is not yet a complete D1 application schema.

## Inventory result

| Item | Worker prototype | PostgreSQL application | Gap |
|---|---:|---:|---:|
| Prisma models | 13 | 40 | 35 PostgreSQL model names are not present as application models in Worker |
| Prisma enums | 5 | 24 | 23 PostgreSQL enum names are not present in Worker |

The Worker file has a minimal `User` model used only for the `OtpCode` cascade probe. It does not represent the full production `User` model. `UserScalarProbe`, `TokenUserProbe`, and `AuthPortUserProbe` are isolated fixtures, not replacements for application models.

### PostgreSQL model names not yet represented as Worker application models

- AdminAuditLog
- AppFeedback
- UserSettings
- UserDevice
- NotificationOutbox
- NotificationOutboxDelivery
- Property
- PropertyTermsAcceptance
- Amenity
- PropertyAmenity
- PropertyImage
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
- Notification
- Conversation
- Message
- RefreshToken
- PasswordResetToken
- SocialCampaign
- SocialAccountConnection
- SocialAnalyticsSnapshot
- PropertyEnquiry

The model-name gap count includes `RefreshToken` and `PasswordResetToken`; the Worker has similarly shaped probe models under different names, but not production application models.

### PostgreSQL enum names not yet represented as Worker application enums

PropertyImageSection, SocialPlatform, SocialPostStatus, InvoiceStatus, PremiumListingStatus, PaymentStatus, UserRole, OwnerRequestStatus, PropertyTransactionType, PropertyDocumentReviewStatus, PropertyType, FurnishingType, PropertyLifecycleStatus, PropertyStatus, VisitStatus, MessageType, NotificationType, BookingStatus, LeaseStatus, MembershipPlanCode, MembershipStatus, SocialCampaignStatus, PropertyEnquiryStatus.

## Important structural findings

1. The Worker schema's `User` model has only `id` and the relation needed by the OtpCode probe. Do not extend it piecemeal without first designing the complete relation graph.
2. The Worker schema's `AuthPortUserProbe`, `AuthPortRefreshTokenProbe`, and `AuthPortPasswordResetTokenProbe` cover a limited auth fixture surface. They are not the production auth tables or an approved migration target.
3. The PostgreSQL schema includes property lifecycle and terms-acceptance records, social publishing state, payment/webhook records, bookings/leases, messaging, notifications/outbox, audit data, and marketplace enquiries. A D1 migration that only ports auth would not be a complete application database.
4. PostgreSQL-specific types and semantics (including Decimal and Json fields, enums, uniqueness, compound indexes, nullable unique fields, and relation delete actions) need explicit SQLite/D1 mapping and round-trip tests. Do not assume that successful probe fixtures prove these mappings.
5. Property media references must remain private R2 object references resolved through authorized short-lived URLs. Do not convert private media to permanent public URLs as part of schema translation.
6. Property submission terms acceptance must remain a backend-persisted record on every submission/resubmission, with timestamp and terms version.
7. Social publication state must preserve the rule that an original private R2 video is deleted only after YouTube publication is confirmed and the YouTube reference is persisted.

## Recommended next sequence

1. Treat this inventory as a planning baseline; keep probe models isolated.
2. Define a full D1 domain model and relation/deletion matrix from the PostgreSQL schema, including all enum and special-type conversions.
3. Resolve cross-cutting product policies before schema lock: account eligibility for password reset, property-terms acceptance versioning, and media object-reference semantics.
4. Build the complete Worker Prisma schema and Wrangler SQL migrations in a separate reviewed change; validate generated SQL against checked-in migrations.
5. Add parity tests for every model's create/read/update/delete behavior, defaults, nullable/unique constraints, indexes, FK enforcement/cascades, and timestamp/Decimal/Json serialization.
6. Only then implement production repository adapters, starting with narrow ports and tests against the full D1 schema.

## Safety boundary

- Do not modify `backend/prisma/schema.prisma` or PostgreSQL migrations.
- Do not provision or migrate a remote D1 database, copy production data, change secrets, route traffic, or deploy a Worker.
- Do not claim a complete D1 application schema or production-ready repository based on the current probe suite.
