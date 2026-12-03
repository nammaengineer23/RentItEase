# User model: D1 relation boundary assessment

**Source:** `backend/prisma/schema.prisma`, `model User` on branch `migration/cloudflare-workers-d1-prototype`.

## Current prototype boundary

The Worker prototype's `UserScalarProbe` mirrors the scalar columns and enum values of the PostgreSQL `User` model. It is an isolated fixture table; it is not the production `User` model, does not contain production data, and is not wired into authentication or application routes.

The scalar probe verifies UUID generation, unique email, nullable unique Firebase UID and phone, enum defaults/updates, boolean defaults, timestamps, nullable soft deletion, and owner-status indexing.

## Relation inventory

The PostgreSQL `User` model declares 24 relation fields. These are intentionally not included in `UserScalarProbe`.

| User relation field | Related model | Notes |
|---|---|---|
| `bookings` | `Booking` | Named tenant relation |
| `ownerConversations` | `Conversation` | Named owner relation |
| `tenantConversations` | `Conversation` | Named tenant relation |
| `favorites` | `Favorite` | |
| `invoices` | `Invoice` | |
| `leases` | `Lease` | Named tenant relation |
| `memberships` | `Membership` | |
| `sentMessages` | `Message` | Named sender relation |
| `notifications` | `Notification` | |
| `notificationOutboxEvents` | `NotificationOutbox` | |
| `otpCodes` | `OtpCode` | Separate isolated probe already exists |
| `passwordResetTokens` | `PasswordResetToken` | |
| `premiumListings` | `PremiumListing` | |
| `properties` | `Property` | |
| `visits` | `PropertyVisit` | Named tenant relation |
| `refreshTokens` | `RefreshToken` | Authentication-sensitive |
| `reviews` | `Review` | |
| `socialMarketingConsents` | `SocialMarketingConsent` | |
| `devices` | `UserDevice` | Push-device registration |
| `settings` | `UserSettings` | Optional one-to-one relation |
| `appFeedback` | `AppFeedback` | |
| `adminAuditLogs` | `AdminAuditLog` | Named admin relation |
| `propertyEnquiries` | `PropertyEnquiry` | |
| `propertyTermsAcceptances` | `PropertyTermsAcceptance` | Submission compliance record |

## Migration implications

- Do not add these relation fields to the Worker Prisma schema until the corresponding models, foreign keys, indexes, uniqueness rules, delete behaviour and query patterns have been reviewed.
- Treat `RefreshToken`, `PasswordResetToken`, bookings, leases, invoices, memberships, notification outbox and property-term acceptance as high-risk dependencies. They need workflow-level concurrency and consistency tests, not just CRUD smoke tests.
- `OtpCode` has an isolated fixture test, but that does not establish that the full User/authentication graph is ready for D1.
- Preserve PostgreSQL schema and migrations unchanged. No production database, credentials, user records or application traffic are involved in this assessment.
- The next safe unit is a dependency/foreign-key audit of one relation family at a time, beginning with authentication-related records before considering application-domain relations.

## Decision

The scalar probe is a limited compatibility result only. **No full User model migration is approved or implied by this assessment.**
