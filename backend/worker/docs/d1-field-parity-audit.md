# D1 field-level parity audit

**Status: structural audit only; not migration-ready.**  
Compared the canonical `backend/prisma/schema.prisma` with
`backend/worker/prisma/schema.prisma` on this branch.

This pass compares model field names and Prisma field type tokens, and enum
member names, for model/enum names present in both schemas. It is a static
source audit, not a database introspection or query-compatibility test. It does
not prove parity for attributes such as `@default`, `@id`, `@unique`,
`@map`, `@@index`, `@@unique`, `@@id`, relation names, referential
actions, check constraints, generated SQL, or runtime behavior.

## Summary

- 17 canonical model names are shared with the Worker schema.
- 10 enum names are shared; all 10 have identical enum member names.
- Among shared models, no differing scalar field type tokens were detected.
- The detected field-name differences are relation fields omitted while their
  related canonical models are not yet implemented, plus the intentional
  Property money/coordinate and PropertyImage storage mappings below.
- This audit does not alter the existing inventory of 23 missing canonical
  models and 14 missing enums in [d1-schema-coverage.md](d1-schema-coverage.md).

## Relation fields not yet represented

These omissions are expected while the related aggregates remain unimplemented;
they must not be mistaken for full relation parity.

- `User`: bookings, ownerConversations, tenantConversations, favorites,
  invoices, leases, memberships, sentMessages, notificationOutboxEvents,
  premiumListings, visits, reviews, socialMarketingConsents, propertyEnquiries.
- `UserDevice`: outboxDeliveries.
- `Property`: bookings, conversations, favorites, leases, premiumListings,
  visits, reviews, socialMarketingConsent, socialMediaPosts, enquiries.
- `Notification`: outboxEvent.

## Intentional scalar/storage mappings requiring explicit conversion tests

### Property

| PostgreSQL field | Worker field | Required mapping |
| --- | --- | --- |
| price Decimal | pricePaise BigInt | INR decimal to integer paise; reject unsupported precision and overflow |
| askingPrice Decimal? | askingPricePaise BigInt? | preserve null; convert exactly to paise |
| dailyRent Decimal? | dailyRentPaise BigInt? | preserve null; convert exactly to paise |
| securityDeposit Decimal | securityDepositPaise BigInt | convert exactly to paise |
| latitude Decimal? | latitudeMicrodegrees Int? | preserve null; define rounding and valid geographic range |
| longitude Decimal? | longitudeMicrodegrees Int? | preserve null; define rounding and valid geographic range |

Do not use floating-point multiplication as the authoritative currency
conversion. Define decimal-string parsing, scale validation, signed integer
bounds, and API serialization tests before migration.

### PropertyImage

| PostgreSQL field | Worker field | Required mapping |
| --- | --- | --- |
| imageUrl String | objectKey String | migrate durable media identity to a private R2 object key |
| publicId String? | (no equivalent) | define legacy cleanup/reconciliation policy; do not silently discard |

R2 object keys must remain private identifiers. Only issue short-lived signed
URLs after the same property visibility/ownership checks used by the API.

## Enum member comparison

The 10 enum types shared by name have identical member names in both schemas.
The 14 canonical enum types listed in the coverage inventory are absent from
the Worker schema and remain blockers for their corresponding domains.

## Required next audit passes

1. Compare every shared model's field attributes, nullability, defaults,
   primary/unique keys, indexes, mapped database names, and relation metadata.
2. Compare migration SQL against generated D1 schema, including FK actions,
   unique-null semantics, check constraints, and timestamp storage.
3. Add conversion tests for every intentional money, coordinate, and media
   mapping, including boundary, null, malformed, and round-trip cases.
4. Add representative repository behavior tests before considering any model
   complete. A Prisma schema that validates or bundles is not evidence of
   application compatibility.
5. Keep all tests local and synthetic. No PostgreSQL production/staging schema,
   D1 instance, R2 bucket, or API traffic was changed by this audit.

## Attribute and index comparison (static)

A second static pass compared Prisma field-attribute text and model-level
attributes for the shared models:

- No attribute-text differences were found on fields whose names and types are
  shared between the two schemas.
- No differing model-level attributes were found except the Property geospatial
  index, which intentionally uses Worker coordinate columns:
  PostgreSQL `@@index([latitude, longitude, isVerified, isAvailable])`;
  Worker `@@index([latitudeMicrodegrees, longitudeMicrodegrees, isVerified, isAvailable])`.
- This does not compare the actual SQL index definitions emitted by Prisma or
  D1, nor does it validate SQLite query plans or index usefulness.
- The PostgreSQL `@db.Decimal(...)` precision annotations are absent by design
  because the Worker schema uses integer paise/microdegree representations;
  these conversions still require boundary and round-trip tests.
