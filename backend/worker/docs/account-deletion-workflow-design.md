# D1 account deletion workflow design (proposal only)

Status: architecture design; not implemented or activated. No D1 migration, endpoint, Firebase call, R2 operation, or account mutation is included.

## Goals

Provide a recoverable account-deletion process compatible with NestJS self-service soft-delete/anonymization, D1 account-state checks, private R2 media, and YouTube publication records. This is not a hard-delete design and must not cascade away financial, contractual, audit, or publication evidence. Never use broad R2 prefixes or delete original videos/reels merely because an owner requested deletion.

## Proposed lifecycle

ACTIVE -> DELETION_REQUESTED -> DEACTIVATION_COMMITTED -> EXTERNAL_IDENTITY_PENDING -> RETENTION_HOLD -> ANONYMIZATION_READY -> ANONYMIZED

Exceptional states:
- CANCELLED: only before deactivation commits; cancellation must not override an independent admin suspension.
- BLOCKED_RETENTION: legal, financial, or contractual hold prevents removal.
- RETRY_REQUIRED: provider operation failed; account remains deactivated.
- MANUAL_REVIEW: inconsistent identity, media ownership, publication evidence, or retention classification.

Never physically delete the canonical User row in this workflow. Any future purge policy requires separate approval.

## Atomic request transaction (D1)

1. Conditionally transition the canonical user using compare-and-set; reject conflicting requests.
2. Set inactive/deleted state so access JWT checks fail on the next guarded request.
3. Revoke every RentItEase refresh session in the same transaction. Reactivation must never revive old sessions.
4. Revoke social marketing consent and stop queued/scheduled publishing.
5. Snapshot immutable provider identifiers such as Firebase UID; never copy credentials or tokens.
6. Insert idempotent workflow/outbox records in the same D1 batch.
7. Capture exact R2 object keys and media IDs into an owner-independent cleanup manifest before references can be removed. The manifest is evidence, not deletion authorization.
8. Preserve audit evidence with actor, request ID, policy version, and timestamps.

Any failed D1 write rolls back the transaction. Never call Firebase or R2 inside it.

## External identity outbox

Use an idempotent outbox unique on request ID plus operation, with leases. Proposed operations:
- FIREBASE_DISABLE_USER
- FIREBASE_REVOKE_REFRESH_TOKENS

Process one leased operation at a time with bounded attempts, exponential backoff, sanitized errors, and a durable manual-review state. Retries must be safe if Firebase completed an operation but the Worker crashed before acknowledging it.

Do not delete the Firebase identity in this phase. Keep the UID for reconciliation and audit. Re-enable on cancellation/reactivation is not automatic and requires a separately authorized transition; old application sessions stay revoked.

If Firebase UID is absent, mark NOT_REQUIRED; do not infer UID from email or phone. If Firebase is unavailable, the application account remains inactive and the outbox retryable.

## Retention classification

Each record class must receive RETAIN, ANONYMIZE, DELETE_AFTER_RETENTION, or MANUAL_REVIEW, with policy version and optional hold reference.

Conservative proposal pending legal/product approval:
- Invoices, payments, refunds, leases, bookings, memberships, premium purchases, and tax/accounting evidence: RETAIN under an approved schedule; no cascade deletion.
- Admin audit logs and security events: RETAIN; preserve event integrity and use a stable tombstone actor reference where supported.
- Terms acceptance and consent history: RETAIN as evidence; revoke current marketing consent immediately.
- Messages, enquiries, reviews, feedback, and profile fields: ANONYMIZE only under an approved field-level policy; preserve safety/abuse evidence where required.
- Device tokens, OTPs, password-reset tokens, refresh sessions, and ephemeral notifications: revoke/delete during the request transaction where safe.
- Owned properties: immediately unpublish and disable availability; do not cascade-delete properties or dependent evidence.

This is an engineering proposal, not legal advice or a statement of statutory retention periods. Product/legal approval is a prerequisite.

## R2 cleanup manifest and publication safeguards

Manifest is independent of User and Property foreign-key cascades and records:
- cleanup item ID and deletion request ID;
- exact canonical object key and bucket identity;
- media category, property/media IDs, source row identity and snapshot timestamp;
- media lifecycle/status and content metadata;
- generated-reel ID and linked YouTube publication ID/URL/published timestamp, when applicable;
- policy decision, not-before timestamp, lease/attempt metadata, and final outcome.

Validate canonical object-key format and D1 ownership references. Never accept object keys from the client.

Eligibility:
- Property images: consider only after unpublishing, retention classification, reference checks, and approved grace period.
- Original uploaded videos: never delete based only on account deletion; require a distinct approved retention rule and publication-aware check.
- Generated reels: preserve when linked to confirmed YouTube publication unless explicit policy authorizes removal. Preserve YouTube evidence even if an object is eventually removed.
- Unpublished, failed, or processing reels: hold for review or approved retention expiry; absence of a YouTube URL is not proof of safe deletion.
- Missing/conflicting references, unknown media kind, active publication attempt, active upload/multipart lease, or policy gap means MANUAL_REVIEW, never deletion.

Before any future object deletion, executor re-checks lease, exact key, canonical D1 references, media status, publication evidence, policy decision, and not-before time immediately before R2. Delete only the exact manifest key. Retain the manifest for an approved audit period. This design does not implement or enable an executor.

## Concurrency and recovery

- Request creation, session revocation, property unpublishing, consent revocation, and outbox insertion are one atomic D1 transaction.
- Refresh rotation conditionally consumes a session only while the canonical user is ACTIVE. The request transaction makes subsequent rotations fail.
- A refresh race has only safe outcomes: refresh completes before deactivation and is revoked by that transaction, or deactivation commits first and refresh cannot issue a replacement.
- Outbox and manifest workers use compare-and-set leases. Stale workers revalidate immediately before external side effects.
- Every external operation is idempotent or has a reconciliation query. Crash after provider success but before D1 acknowledgement must be recoverable.
- Bounded exponential retries; exhausted retries move to MANUAL_REVIEW without reactivating the account.

## API and authorization

- A user may request deletion only for their own canonical account after recent authentication / step-up verification.
- Admins may inspect status and resolve approved exceptions, but cannot bypass retention or publication guards.
- Status responses expose safe state/timestamps only, never Firebase identifiers, R2 keys, tokens, or raw provider errors.
- Duplicate requests are idempotent and return existing state.
- Account remains inactive throughout pending, retry, and hold states.

## Acceptance tests

1. Atomic rollback if any request-transaction write fails.
2. Request racing refresh rotation in both orderings; no usable session after request commit.
3. Existing access JWT rejected after deactivation; Firebase exchange and refresh fail closed.
4. Duplicate request and duplicate outbox delivery are idempotent.
5. Firebase disable/revoke success, timeout, and success-before-worker-crash reconcile safely.
6. Missing Firebase UID is marked not required.
7. Retention holds block anonymization/purge; financial and lease evidence remains.
8. Manifest survives User/Property reference changes and FK cascades.
9. Exact-key validation rejects malformed, cross-owner, and noncanonical keys.
10. Published reel, active publication attempt, original video, and unpublished reel follow separate rules.
11. Active multipart/cleanup leases prevent conflicting actions; stale worker cannot perform R2 operation.
12. All provider behavior is injected and synthetic; tests never contact live Firebase or R2.


## Verified Worker D1 migration inventory (2026-12-28)

This section records the SQL migration history on the Worker prototype branch. It is a source-controlled migration audit, not a remote D1 catalog query and not proof that migrations have been applied to any deployed database.

### Existing canonical account tables

| Table | Migration | Relevant relationship / behavior |
|---|---|---|
| User | 0011 | Canonical account row; unique email, Firebase UID and phone; active/deleted state. |
| UserSettings | 0013 | User FK with ON DELETE CASCADE; one row per user. |
| AppFeedback | 0013 | User FK with ON DELETE CASCADE. |
| UserDevice | 0014 | User FK with ON DELETE CASCADE; device token unique. |
| Notification | 0014 | User FK with ON DELETE CASCADE. |
| RefreshToken | 0015 | User FK with ON DELETE CASCADE; indexed by userId. |
| PasswordResetToken | 0015 | User FK with ON DELETE CASCADE. |
| OtpCode | 0015 | User FK with ON DELETE CASCADE. |
| AdminAuditLog | 0016 | adminId FK uses ON DELETE SET NULL, preserving audit rows when an admin account is deleted. |
| NotificationOutbox | 0024 | User FK and optional Notification FK both use ON DELETE CASCADE; idempotency key unique. |
| NotificationOutboxDelivery | 0024 | Outbox event and UserDevice FKs use ON DELETE CASCADE; unique event/device pair. |

Important distinction: NotificationOutbox is a notification-delivery queue, not a Firebase account lifecycle outbox. No dedicated account deletion request or Firebase disable/revoke outbox table exists in the inspected migration directory.

### Existing property, media and publication tables

| Table | Migration | Relevant relationship / behavior |
|---|---|---|
| Property | 0017 | ownerId -> User.id ON DELETE CASCADE. |
| PropertyAmenity | 0017 | Property and Amenity FKs both cascade. |
| PropertyTermsAcceptance | 0018 | Property and User FKs both cascade; stores terms version and acceptedAt. |
| PropertyImage | 0019 | Property FK cascades; stores private objectKey. |
| Favorite, Review | 0021 | User and Property FKs cascade. |
| PropertyVisit, PropertyEnquiry | 0022 | User and Property FKs cascade. |
| PropertyMediaUploadIntent | 0025 | Property FK cascades; ownerId is stored but has no User FK in this SQL migration. |
| PropertyOriginalVideoAsset | 0026 | Property and upload-intent FKs cascade; ownerId is stored but has no User FK. Stores YouTube publication metadata. |
| PropertyGeneratedReel | 0027 | Property and User FKs cascade. Stores objectKey and YouTube publication ID/URL/time. |
| PropertyGeneratedReelUploadIntent | 0028 | Property and User FKs cascade. |
| SocialMarketingConsent | 0029 | Property and User FKs cascade; consent revocation is represented by approved/revokedAt. |
| PropertyReelRenderJob | 0030 | Render work with status, attempts and lease fields; runtime D1 inspection confirms four FKs: Property CASCADE, User CASCADE, original-video asset CASCADE, generated-reel output SET NULL. |
| YouTubeOAuthCredential | 0031 | User FK cascades; stores encrypted credential envelope, status and key version. |
| YouTubeOAuthAuditEvent | 0032, rebuilt in 0035 | User FK cascades; credential FK uses ON DELETE SET NULL. This is not an independent retention-safe audit ledger for account deletion. |
| YouTubeOAuthAuthorizationSession | 0033 | User FK cascades; one-time OAuth state and encrypted PKCE verifier. |
| YoutubePublicationAttempt | 0034 | Generated-reel and User FKs cascade; unique attempt per asset. |
| PropertyMediaOrphanCleanupJob | 0036 | Intentionally no User/Property/upload-intent FK; exact objectKey and lease fields survive cascades. |
| PropertyMediaMultipartSession | 0038 plus 0042-0043 | Intentionally no User/Property/upload-intent FK; stores owner/property IDs, exact key, R2 upload ID, status, lease, expected bytes and recovery action. |
| PropertyMediaMultipartPart | 0039, altered in 0040 | Session FK cascades; stores part number, ETag, byte size and upload claim fields. |
| PropertyMediaMultipartPartClaim | 0041 | Session FK cascades; unique session/part claim with expiry. |

Migration 0037 adds an AFTER DELETE trigger for pending IMAGE upload intents only. It queues an independent orphan-cleanup job after the upload expiry grace period. It does not create an account deletion manifest and does not make original-video or generated-reel deletion safe.


### Isolated local D1 runtime inspection (2026-12-28)

The Worker Prototype GitHub Actions job applied the complete migration directory to Wrangler's isolated local D1 database and ran `scripts/inspect-local-full-d1-catalog.mjs`. This was local-only: no remote D1 binding, live credentials, Firebase calls, or R2 binding/operations were used.

Verified runtime results from successful Worker job run 52303535981 (catalog inspection step passed):
- Source SQL migration files: 44.
- Applied D1 migration records: 44; exact filename set matched the source migration directory.
- SQLite catalog tables: 51, including Wrangler's `d1_migrations` ledger and isolated compatibility/probe tables.
- Runtime indexes: 92, including explicit indexes and SQLite autoindexes.
- Runtime foreign-key edges: 53.
- `PRAGMA foreign_key_check`: zero violations.
- Every table's columns, foreign-key actions, and index list were emitted in the job log. The property-specific catalog inspector also passed.
- The full Worker job completed successfully, including the existing property CHECK/UNIQUE/FK constraint suite, Wrangler failed-migration rollback/retry/idempotency probe, and local Worker health/Prisma checks.

Runtime-specific relationship findings:
1. `PropertyReelRenderJob` has four actual D1 foreign keys, despite its Worker Prisma model not declaring relation fields: `propertyId -> Property.id ON DELETE CASCADE`; `ownerId -> User.id ON DELETE CASCADE`; `sourceVideoAssetId -> PropertyOriginalVideoAsset.id ON DELETE CASCADE`; and `outputGeneratedReelId -> PropertyGeneratedReel.id ON DELETE SET NULL`. Account deletion can erase render jobs through the owner cascade; property deletion can erase them through the property cascade. Deleting the source original-video asset also cascades the job.
2. `PropertyGeneratedReelUploadIntent` has both owner and property FKs with ON DELETE CASCADE. This confirms the generated-reel upload intent is not an independent recovery ledger.
3. `PropertyOriginalVideoAsset` has property and upload-intent FKs with ON DELETE CASCADE, but no direct owner FK. The upload intent itself has a property FK and no direct owner FK.
4. `PropertyMediaMultipartSession` and `PropertyMediaOrphanCleanupJob` have zero foreign keys, as intended. Their part and part-claim child tables each have a session FK with ON DELETE CASCADE.
5. `YouTubeOAuthAuditEvent.ownerId` has ON DELETE CASCADE; its credential FK uses ON DELETE SET NULL. It is not retained across physical User deletion.
6. `YoutubePublicationAttempt` has owner and generated-reel FKs, both ON DELETE CASCADE.
7. `AdminAuditLog.adminId` uses ON DELETE SET NULL, preserving the audit row.

The runtime inspection supersedes static assumptions where the SQL catalog provides more authoritative evidence. The Prisma schema is not a complete representation of all D1 foreign-key edges: the render-job FKs are present in SQL even though they are not represented as Prisma relations.

The catalog inspector uses one Wrangler query per table for its column, foreign-key and index graph. This per-table implementation passed the complete Worker Prototype workflow on commit 6321c06fe8dd874a610f88a75ab6764cdf882dd4, including the isolated D1 constraint suite, migration rollback/retry/idempotency probe, and local Worker health/Prisma checks.

### Confirmed relationship hazards

1. Physical User deletion cascades through refresh sessions, reset tokens, OTPs, devices, notifications, notification outbox, properties, generated reels, social consent, OAuth credentials, OAuth audit events and OAuth authorization sessions. Property deletion separately cascades through property images, terms acceptances, original-video assets, generated reels, consent and publication attempts.
2. AdminAuditLog is the exception in this group: its adminId becomes NULL rather than deleting the audit row. However, the row does not itself provide a durable account-deletion request ID or immutable account tombstone.
3. PropertyMediaUploadIntent.ownerId and PropertyOriginalVideoAsset.ownerId are not User foreign keys in their SQL migrations. This helps those rows avoid a direct User cascade, but the upload intent and original-video asset still cascade from Property.
4. PropertyMediaOrphanCleanupJob and PropertyMediaMultipartSession are deliberately independent of Property/User FKs. They are useful recovery precedents, but their schemas and executors have narrower media-operation semantics and must not be repurposed as a general account deletion queue.
5. PropertyGeneratedReel and YoutubePublicationAttempt both cascade from User and Property. A hard delete can therefore erase publication evidence unless it is snapshotted first.
6. YouTubeOAuthAuditEvent currently cascades from User despite its audit role. If account deletion is meant to preserve this evidence, its retention strategy must be addressed explicitly rather than assuming the table is append-only across account deletion.

### Schema parity and catalog limitations

- The current parity script reads every SQL file in backend/worker/migrations, but its manifest's strict column/index/foreign-key contract is scoped to the Property dependency graph and the listed property tables.
- The Worker Prisma schema contains additional models and relation declarations beyond those whose SQL migration parity is covered by that property manifest.
- The SQL migration directory contains 44 files, including isolated compatibility probes (with two separately numbered 0026 migrations). Probe tables such as UserScalarProbe, TokenUserProbe and AuthPortUserProbe are not canonical application User/auth tables and must not be mistaken for production account tables.
- No live, staging, or remote D1 catalog was queried. To prove applied catalog state, a separately authorized synthetic/local D1 run should execute the full migration sequence and inspect PRAGMA table_list, table_info, foreign_key_list, index_list and index_info. Do not use production D1 for this verification.

### Updated migration conclusion

Do not add account-deletion tables until the retention policy and external identity semantics are approved. The current migration inventory confirms that the existing User, RefreshToken, SocialMarketingConsent, publication and media tables should be reused as source records. The missing logical capabilities remain:
- a durable account deletion request/state record;
- a Firebase disable/revoke outbox distinct from NotificationOutbox;
- a retention decision/hold ledger;
- an owner-independent account media manifest that snapshots exact keys and publication evidence before any cascade can remove source rows.

The manifest must preserve source identifiers and publication evidence without creating cascading foreign keys to User or Property. The future implementation must remain a soft-deactivation/anonymization workflow; it must not physically delete User or automatically delete R2 originals/reels.

## Implementation gates

Do not implement until product/legal approves record-level retention and anonymization; product chooses Firebase disable/revoke and cancellation/reactivation semantics; media owner approves original-video and generated-reel retention; D1 schema inventory is reconciled with current media/social tables and foreign keys; and recent-auth/API authorization requirements are agreed.

After approval, implement separately: D1 schema and repository tests; request transaction and refresh-race tests; Firebase outbox with fake provider; retention classification; media manifest capture; then a separately gated exact-key executor. No production enablement is implied by merging these steps.


## Isolated local D1 runtime migration verification (2026-12-28)

The Worker Prototype GitHub Actions job applied the complete source-controlled migration sequence to Wrangler's **local** D1 database and inspected the resulting SQLite catalog. This is runtime evidence, not just a static SQL-file review.

- Source migration files discovered: **44**.
- Rows recorded in local `d1_migrations`: **44**, with exact filename-set equality against the source directory.
- Actual SQLite catalog: **51 tables**, **53 foreign-key constraints**, and **92 indexes** (including SQLite primary-key/unique autoindexes).
- `PRAGMA foreign_key_check`: **0 violations**.
- The 51-table total includes the intentionally retained synthetic compatibility/probe tables and `d1_migrations`; it is not a count of only production-domain tables.
- The inspector emits the actual table columns, foreign-key targets/actions, index names/uniqueness/origin/partial status, and table DDL. It reads schema metadata only; no application rows are read.
- Scope was Wrangler local D1 only. No remote D1 binding, production database, Firebase, or R2 operation was used.

### Runtime-confirmed account and media relationships

Selected results from `PRAGMA foreign_key_list`:

| Child table.column | Parent | ON DELETE |
|---|---|---|
| `Property.ownerId` | `User.id` | CASCADE |
| `RefreshToken.userId` | `User.id` | CASCADE |
| `NotificationOutbox.userId` | `User.id` | CASCADE |
| `PropertyGeneratedReel.ownerId` | `User.id` | CASCADE |
| `PropertyGeneratedReel.propertyId` | `Property.id` | CASCADE |
| `PropertyGeneratedReelUploadIntent.ownerId` | `User.id` | CASCADE |
| `PropertyOriginalVideoAsset.propertyId` | `Property.id` | CASCADE |
| `PropertyOriginalVideoAsset.uploadIntentId` | `PropertyMediaUploadIntent.id` | CASCADE |
| `YoutubePublicationAttempt.ownerId` | `User.id` | CASCADE |
| `YoutubePublicationAttempt.assetId` | `PropertyGeneratedReel.id` | CASCADE |
| `YouTubeOAuthAuditEvent.ownerId` | `User.id` | CASCADE |
| `YouTubeOAuthAuditEvent.credentialId` | `YouTubeOAuthCredential.id` | SET NULL |
| `AdminAuditLog.adminId` | `User.id` | SET NULL |
| `PropertyReelRenderJob.outputGeneratedReelId` | `PropertyGeneratedReel.id` | SET NULL |
| `PropertyReelRenderJob.sourceVideoAssetId` | `PropertyOriginalVideoAsset.id` | CASCADE |

Important corrections/confirmation from the actual catalog:

- `PropertyOriginalVideoAsset.ownerId` is not a direct User FK; the asset is nevertheless deleted through its Property and upload-intent relationships.
- `PropertyMediaUploadIntent.ownerId` is not a direct User FK; its Property FK cascades.
- `PropertyGeneratedReelUploadIntent.ownerId` **is** a User FK with CASCADE.
- `PropertyReelRenderJob` has four real D1 foreign keys, including owner/property and source/output links; the earlier schema-only note that its Worker model lacked declared relations must not be mistaken for absence of SQL constraints.
- `PropertyMediaMultipartSession` and `PropertyMediaOrphanCleanupJob` have zero foreign keys, as intended, so recovery/cleanup records survive account/property cascades. Multipart parts and part claims each have a CASCADE FK to their multipart session.

### Index and catalog observations

The local catalog contains 92 indexes across all 51 tables. Relevant examples include:
- `User`: five indexes (primary-key autoindex plus four unique/ordinary indexes).
- `Property`: eight indexes, including owner/createdAt and public visibility/location query indexes.
- `PropertyMediaMultipartSession`: seven indexes, including owner/status, status/nextAttemptAt, and status/expiry.
- `PropertyMediaOrphanCleanupJob`: five indexes, including status/lease expiry and status/availableAt.
- `YouTubeOAuthAuditEvent`: owner/createdAt and credential/createdAt indexes.
- `YoutubePublicationAttempt`: owner/status index plus primary and unique autoindexes.

The complete per-table column, FK, index, and DDL inventory is emitted in the successful CI job log by `scripts/inspect-local-full-d1-catalog.mjs`. The focused runtime report above is intentionally summarized here rather than copying the entire catalog into this design document.

### Verification limitations and migration-design consequence

This establishes that the **current checked-in migration sequence applies successfully to an isolated local D1 instance and produces a referentially consistent catalog**. It does not prove that any remote/staging D1 database has these migrations applied, nor does it validate data migration from PostgreSQL or application-level parity.

No account-deletion migration should be authored yet. Runtime evidence strengthens the reason to avoid hard deletion: User and Property cascades can erase OAuth audit history, generated reels and publication attempts; existing cleanup records are not a general account media manifest or Firebase identity outbox. The next design step remains to obtain explicit retention/legal policy and define the account-deletion request, durable Firebase disable/revoke outbox, retention holds, and owner-independent media manifest before choosing new tables or FK actions.
## Detailed retention and anonymization matrix (decision draft, 2026-12-28)

This is an engineering proposal, not an approved policy or legal advice. The provisional handling below is deliberately conservative. No retention duration is invented, and no row authorizes deletion. The terms mean:
- REVOKE/DELETE NOW: invalidate credentials or ephemeral operational records at request time where transactionally safe.
- RETAIN: preserve record integrity and restrict access.
- ANONYMIZE: remove direct identifiers only after a field-level map and re-identification review are approved.
- DELETE AFTER APPROVED PERIOD: retain until an approved trigger and duration have elapsed.
- HOLD / MANUAL REVIEW: no deletion or anonymization until the dependency is resolved.

| Category and records | Provisional request-time handling | Later handling and safeguards | Approval still required |
|---|---|---|---|
| Canonical User identity | Deactivate immediately; retain canonical row and stable internal ID. Block login, refresh and protected access. Do not replace email/phone with synthetic values yet. | Anonymize direct identifiers only through a versioned field map; never hard-delete via FK cascade. | Fields to retain/erase; tombstone format; cancellation, reactivation and re-registration rules. |
| RefreshToken | Revoke every RentItEase refresh session atomically with deactivation; old sessions must not revive after reactivation. | Delete revoked rows after any approved security-evidence period. | Whether revoked-session metadata is retained and for how long. |
| PasswordResetToken and OtpCode | Invalidate and delete outstanding secrets immediately. | Retain only minimized non-secret security event metadata if needed. | Security-event retention period and minimum fields. |
| UserDevice | Disable/delete push tokens; prevent queued sends after deactivation. | Delete token material; keep only minimized delivery evidence if required. | Delivery audit retention and treatment of pending sends. |
| Firebase identity | Queue disable and refresh-token revocation; do not call Firebase inside the D1 transaction or delete the provider identity in the initial workflow. | Reconcile provider outcomes idempotently; keep UID only in restricted workflow evidence. | Disable/revoke semantics, recovery/reactivation, eventual deletion policy and retry/manual-review rules. |
| UserSettings | No need to block deactivation; snapshot only settings needed for continuity. | Delete or anonymize unless a specific setting is required for a retained service or investigation. | Preferences needed for accessibility, support, fraud or analytics. |
| Notification, NotificationOutbox and NotificationOutboxDelivery | Stop new sends; cancel unsent account-targeted deliveries where safe. NotificationOutbox is not the future Firebase lifecycle outbox. | Delete ephemeral content after an approved period; retain minimal delivery evidence if required. | Notification-body and delivery-attempt retention; queued-event semantics. |
| AppFeedback | Restrict access; do not assume feedback is anonymous. | Anonymize reporter identifiers/free text only after support, abuse and safety review. | Support/abuse evidence needs and free-text redaction rules. |
| Owned Property and listing details | Unpublish, mark unavailable, stop enquiries/marketing and prevent edits. Preserve property row; never cascade-delete. | Retain transaction/dispute evidence; remove public listing content and anonymize owner contact fields under approved schedule. | Occupied/leased property, disputes, deposits, address/contact data and existing-tenant visibility. |
| PropertyTermsAcceptance | Preserve terms version, acceptedAt and integrity; restrict access. | Retain for approved evidence period; minimize identifiers only if evidentiary value survives. | Required evidence fields and limitation/recordkeeping period. |
| PropertyImage | Unpublish; snapshot exact canonical R2 key and source identity before references can change. No prefix deletion. | Delete exact objects only after approved grace period, legal-hold check, reference check and lease revalidation. | Image retention period, property dispute exceptions and third-party personal data. |
| PropertyOriginalVideoAsset and upload intents | Preserve original video and publication linkage. Never delete solely because account is deactivated or a reel was generated. | Separate retain/quarantine/delete policy; publication confirmation alone is not automatic deletion authority. | Whether/when source videos may be deleted after publication; consent/licensing and active render/appeal rules. |
| PropertyGeneratedReel and YoutubePublicationAttempt | Preserve publication IDs, URL, published timestamp, processing/privacy confirmation and attempt evidence. Stop future scheduled publishing and revoke consent. | Published reels retained by default. Distinguish deleting the R2 copy from requesting removal on YouTube. Failed/unpublished reels need separate expiry/hold policy. | Published and failed reel retention; takedown authority and consent-withdrawal effects. |
| PropertyReelRenderJob, upload intents, multipart sessions/parts/claims | Stop new work; transition only through their own state machines. Preserve in-flight leases/recovery evidence. | Expire temporary artifacts through guarded recovery only. Do not reuse the image-only orphan executor as a generic account-media deleter. | Cancellation semantics, recovery window, and active-job/legal-hold treatment. |
| SocialMarketingConsent | Revoke immediately; stop queued/scheduled publication; record consent version and revocation time. | Retain minimum consent/revocation evidence for approved period. | Evidence fields, retention period and already-published third-party content scope. |
| YouTubeOAuthCredential and YouTubeOAuthAuthorizationSession | Revoke provider grants where supported; invalidate/delete one-time state and encrypted PKCE verifier; stop token use. | Delete encrypted credential material after revocation is reconciled; retain minimal non-secret audit evidence. | Provider revocation behavior, key lifecycle, retry and audit policy. |
| YouTubeOAuthAuditEvent | Snapshot minimal audit evidence before any cascade; strip secrets. Current owner FK cascades, so it is not durable across hard deletion. | Retain a minimized independent audit record if required; do not assume current table survives User deletion. | Audit fields, privacy redaction and retention period. |
| Property visits, favorites and reviews | Preserve rows tied to bookings, disputes, fraud or moderation. Remove from public display only if approved. | Delete low-risk favorites when operationally safe; anonymize/delete visits and reviews only under approved purpose and authenticity rules. | Analytics need, review moderation/appeal and visit-to-booking dependencies. |
| Property enquiries, conversations and messages | Preserve safety, fraud, dispute and transaction context; stop new contact. Never delete a whole conversation because one participant requests deletion. | Consider per-author anonymization while preserving other participants' content/thread integrity; redact contact details only under approved policy. | Message body, attachments, sender reference, timestamps, third-party rights and abuse holds. |
| Booking, Lease, Invoice, payments/refunds, Membership and PremiumListing | HOLD / MANUAL REVIEW for active, pending, unpaid or disputed relationships. These exist in the Prisma inventory; not all are in the inspected Worker D1 migration set. | Retain financial, tax, payment, contract and dispute evidence for approved periods; pseudonymize only fields not required for those purposes. | Legal/accounting periods, payment-provider rules, deposits, active leases/bookings and D1 scope parity. |
| AdminAuditLog and security events | Preserve actor/action/time/request correlation and integrity; avoid unnecessary direct identifiers or secrets. AdminAuditLog currently SET NULLs adminId on User deletion. | Keep restricted, minimized evidence for approved period; use stable tombstone actor reference if needed. | Audit retention, immutable fields, pseudonymous actor key and investigation holds. |
| Future deletion request, retention decision and media manifest | Not present as account-lifecycle tables. Future workflow must snapshot request, policy version, category decision/hold, source IDs and exact keys before cascades or external effects. | Keep independent of User/Property FKs. No R2 executor until policy and safety tests are approved. | Fields, audit period, hold authority, approval roles and exact-key deletion authorization. |

### Mandatory decision gates

1. Jurisdiction and legal basis: identify applicable privacy, consumer, tax/accounting, contract, payment and platform obligations. Legal counsel must provide actual periods and exceptions.
2. Retention schedule: approve a duration and start event for every retained category (such as request time, transaction closure, lease end, invoice issue, dispute closure, consent revocation or publication confirmation); define holds and release authority.
3. Field-level anonymization: identify direct/indirect identifiers per table, free-text and attachment treatment, collision-safe replacement, re-identification risk, and whether reversibility is needed for disputes.
4. Active relationships: define handling for leases, bookings, deposits, unpaid invoices, refunds, property access, support cases and co-participants; distinguish blocked completion from immediate access deactivation.
5. Third-party publication: define consent withdrawal for future posts versus already-published YouTube content; define source-video and generated-reel retention separately.
6. Identity/session semantics: approve Firebase disable/revoke, recovery/reactivation, refresh-session invalidation and same-email/phone re-registration.
7. Operational authorization: define who may place/release holds, inspect evidence, approve exceptional erasure and authorize exact-key R2 deletion.
8. D1 scope parity: reconcile Prisma-only business records (Booking, Lease, Invoice, Membership, PremiumListing, Conversation and Message) with the Worker D1 migration plan before claiming complete account-lifecycle coverage.

### Safe default while decisions remain open

Deactivate access; revoke refresh sessions and active credentials; revoke marketing consent; stop new publication; unpublish owner listings; preserve the canonical User and business, publication, contractual and audit evidence; place uncertain records and media on hold. Do not anonymize or delete retained-domain data, hard-delete User/Property, or run R2 deletion. This is a temporary conservative default, not a decision to retain everything forever.

### Approval record required before migrations

Product/legal approval must be versioned and identify approvers, jurisdictions/legal basis, per-category action, exact duration and start event, hold conditions/release authority, field-level anonymization map, active-contract handling, Firebase policy, YouTube/source-media policy and audit retention. Only then should schema changes encode the approved policy. This draft authorizes no migration, endpoint, Firebase operation or R2 deletion.

## Account-deletion state transitions and retention-hold decision flow (design only, 2026-12-28)

This section refines the earlier lifecycle into independently recoverable state dimensions. It is intentionally schema-neutral: names below are logical states, not proposed SQL enum values or migration instructions. A single linear status is insufficient because Firebase reconciliation, category-specific retention holds, and media work can progress independently. A hold on an invoice or one media item must not accidentally keep credentials active, nor should an unrelated completed task override that hold.

### State dimensions

| Dimension | States | Meaning |
|---|---|---|
| Account request | ACTIVE, REQUESTED, DEACTIVATED, CANCELLED, COMPLETED, MANUAL_REVIEW | User-facing lifecycle. DEACTIVATED is the security boundary; COMPLETED means all required policy actions are resolved, not necessarily that every retained record is erased. |
| External identity | NOT_REQUIRED, PENDING, DISABLE_PENDING, REVOKE_PENDING, CONFIRMED, RETRY_REQUIRED, MANUAL_REVIEW | Firebase/provider disable and refresh-token revocation progress. Keep disable and revoke outcomes separately auditable even if a compact public status is shown. |
| Retention assessment (per category/record group) | UNASSESSED, RETAIN, ANONYMIZE_READY, DELETE_AFTER, HOLD, MANUAL_REVIEW, COMPLETED | A decision for each category, with policy version, reason code, reviewer/authority and timestamps. A category can be held while other categories progress. |
| Media item | SNAPSHOTTED, QUARANTINED, HOLD, ELIGIBLE_AFTER, DELETE_PENDING, DELETED, PRESERVE, MANUAL_REVIEW | Exact-key media lifecycle. Existing upload/multipart and orphan-cleanup state machines remain authoritative for their own sessions; this is not permission to reuse their executor. |
| Workflow operation | PENDING, LEASED, SUCCEEDED, RETRY_WAIT, FAILED_REQUIRES_REVIEW | Durable operation status for each idempotent action. Provider success must be reconciled before marking SUCCEEDED. |

Do not overload User.isActive/deletedAt or a single deletionStatus field to represent all these dimensions. The canonical account is deactivated once; per-category and provider progress are separate. If the eventual API exposes one summary state, it must be derived deterministically from these dimensions and must not hide a hold or failed external identity action.

### Allowed account-request transitions

| From | To | Preconditions and required effects |
|---|---|---|
| ACTIVE | REQUESTED | Authenticated self-service request; recent-auth/step-up check; idempotency key; request and policy version recorded. No irreversible erasure occurs here. |
| REQUESTED | DEACTIVATED | One atomic D1 transaction: compare-and-set canonical account state; revoke all app refresh sessions; revoke marketing consent; stop/cancel eligible future publication work; unpublish owner listings and block edits; snapshot Firebase UID and exact media/source references; create durable operation and retention-assessment records. If any required write fails, transaction rolls back and state remains REQUESTED/ACTIVE according to the actual committed state. |
| REQUESTED | CANCELLED | Allowed only before deactivation transaction commits, and only if no independent suspension, fraud hold or admin restriction applies. |
| DEACTIVATED | DEACTIVATED | Normal processing state while provider actions, retention decisions and category tasks progress. Retries and holds do not reactivate the account. |
| DEACTIVATED | MANUAL_REVIEW | Identity mismatch, missing/corrupt ownership evidence, conflicting media references, unknown policy category, repeated provider failure, or inconsistent workflow state. |
| DEACTIVATED | COMPLETED | Only when every required external identity operation is confirmed or explicitly NOT_REQUIRED; every category has an approved terminal decision; all due anonymization/deletion operations are verified; all holds are resolved or are explicitly classified as retained obligations under approved policy; and audit evidence is complete. |
| MANUAL_REVIEW | DEACTIVATED | Authorized reviewer resolves the inconsistency with recorded evidence and a permitted next action. No direct transition to COMPLETED. |
| DEACTIVATED / MANUAL_REVIEW | CANCELLED | Not allowed as a general rollback. After deactivation, restoration is a distinct, authorized reactivation workflow with fresh identity verification, new sessions, and explicit policy checks; it must not undo consent revocation, restore queued publishing, or revive old refresh tokens. |
| COMPLETED | any active state | Not allowed. A later correction or erasure request creates a separately versioned workflow; it must not mutate the completed audit history. |

The request transaction must be idempotent: repeated requests return the existing request state and do not create duplicate operations. Account deactivation is the immediate security action; it must not wait for legal retention assessment or Firebase availability.

### Retention decision precedence

Evaluate each category/record group in this order. Stop at the first applicable higher-priority condition:

1. **Legal hold, court/regulatory request, active investigation, fraud/safety case, or documented dispute hold:** assign HOLD; record the authority/reference, scope, start time, review date and release authority. No anonymization or deletion for the held scope.
2. **Active contract, tenancy, booking, payment, refund, deposit, tax/accounting or other approved business-record obligation:** assign RETAIN or HOLD according to the approved schedule. Do not erase the identity fields necessary to perform the obligation or resolve a dispute.
3. **Third-party rights or shared record:** preserve other participants' rights and thread/transaction integrity. Prefer scoped author anonymization only if the approved policy allows it; never delete a shared conversation or property record wholesale.
4. **Security, consent, audit or publication evidence requirement:** retain the minimum approved evidence, strip secrets, restrict access, and preserve event integrity. Consent revocation takes effect for future marketing immediately even while the revocation evidence is retained.
5. **Approved anonymization rule exists and no higher-priority hold applies:** assign ANONYMIZE_READY with exact fields, transformation version, validation checks and due time.
6. **Approved deletion rule exists, retention trigger has occurred, and no hold/reference/lease remains:** assign DELETE_AFTER or ELIGIBLE_AFTER with exact due time. A worker may execute only after revalidating the policy decision and source references immediately before the side effect.
7. **No matching approved rule, ambiguous category, missing source, or uncertain ownership:** assign MANUAL_REVIEW. Unknown must never default to delete or anonymize.

A hold is scoped by default to the affected records/category, not automatically the entire account. An account-wide hold is permitted only where the approved authority explicitly says so. A hold never restores login, refresh sessions, owner listing visibility, marketing consent or publishing permission.

### Decision and execution flow

1. **Authenticate and accept request.** Verify the canonical user, recent authentication, self-only authority, idempotency key and absence of conflicting state.
2. **Commit deactivation boundary.** In one D1 transaction, deactivate the account, revoke application refresh sessions, revoke marketing consent, block new owner activity, unpublish listings, capture provider identifiers and exact media/source references, and enqueue durable work. Do not call Firebase or R2 inside the transaction.
3. **Run independent safety operations.** Cancel future publication and prevent new uploads/renders using their own guarded transitions. Revoke Firebase identity/refresh tokens through an idempotent outbox. These operations continue even if a category is on retention hold.
4. **Inventory before transformation.** Enumerate all records by canonical owner and relationship, including shared/third-party records and Prisma-only business categories not yet represented in the inspected D1 migrations. Reconcile counts and source identities; missing inventory or schema parity means MANUAL_REVIEW, not an empty category.
5. **Assign category decisions.** Apply the precedence rules to each category/record group. Persist policy version, action, reason code, legal-hold reference, reviewer, decidedAt and notBefore. Require dual approval for exceptional overrides if product/legal policy specifies it.
6. **Build media evidence manifest.** Snapshot exact bucket identity, canonical object key, source row/media ID, media type, property/owner IDs, object metadata, upload/render/publication state, YouTube evidence, active leases and retention decision. The manifest is owner-independent and survives User/Property cascades. Do not accept client-supplied keys.
7. **Execute only due approved actions.** Anonymization uses an explicit field map and preserves required referential integrity. Media deletion uses exact manifest keys only. Re-check hold, due time, canonical references, active leases, publication evidence, policy version and current lease immediately before external effects. Never delete original video or generated reel under a generic account cleanup rule.
8. **Verify and reconcile.** Read back database changes and provider outcomes; record before/after evidence without copying secrets. If a provider succeeded but acknowledgement was lost, reconcile by provider state rather than repeating a destructive operation blindly.
9. **Close or retain.** Mark COMPLETED only when terminal conditions are met. A record classified RETAIN can be terminal for the workflow only when the approved policy defines its retention obligation and evidence is preserved. Outstanding holds or unresolved provider operations keep the request open or in MANUAL_REVIEW; the account stays deactivated.

### Hold lifecycle and release controls

- HOLD requires a non-empty reason code, scope, authority/source reference, createdAt, reviewAt and releaseAuthority. Sensitive legal details belong in a restricted evidence store, not a user-visible status response.
- A hold can be placed by an authorized legal/compliance/admin process; a user or ordinary background worker cannot release it.
- Release requires the designated authority, a recorded decision and a new evaluation under the currently approved policy version. Release does not itself authorize deletion; the retention decision must be recomputed and its due time checked.
- Holds are additive. If one record has multiple holds, all must be released before any destructive action. A released hold must not erase the history of earlier holds.
- A hold that expires or reaches reviewAt is a prompt for review, not automatic release.
- Any new hold arriving after an item becomes eligible but before the final side effect must win: the executor must re-check the hold immediately before acting and stop if a hold is active.
- If a hold arrives after an irreversible action has completed, preserve the operation evidence and route the incident to MANUAL_REVIEW; do not claim the action can be rolled back.

### Required concurrency and failure invariants

1. The deactivation transaction wins or loses atomically against refresh rotation; after it commits, no old or replacement application refresh session can be used.
2. Duplicate request, outbox delivery, hold placement, hold release and category evaluation are idempotent with stable operation IDs.
3. Every worker action uses a lease with expiry and compare-and-set ownership; stale workers revalidate the lease and hold state immediately before any provider/database/media side effect.
4. Policy version is pinned to each decision. A policy change requires explicit re-evaluation; it must not silently change the meaning of an already leased deletion.
5. Provider errors, unknown ownership, missing category inventory, incomplete D1 parity, active multipart/render/publication work, or mismatched media metadata fail closed to retry or MANUAL_REVIEW.
6. No account lifecycle path performs a broad R2 prefix delete, hard-deletes User/Property, or cascades away publication/contract/audit evidence.
7. Reactivation is separate from cancellation: it requires fresh authorization, a new session generation, explicit Firebase handling and a deliberate owner/listing/consent decision. Previously revoked consent and old sessions remain revoked.

### Acceptance scenarios to add before implementation

- Account deactivation commits while Firebase is unavailable; account remains blocked and the outbox retries.
- A legal hold on one invoice does not prevent refresh revocation, listing unpublication or consent revocation, but blocks anonymization of the held invoice scope.
- Two independent holds on one media item require both releases; review date passing does not auto-release either.
- A new hold placed while a media worker is waiting prevents the exact-key delete at its final pre-effect check.
- A shared conversation preserves the other participant's messages while the requesting author's approved fields are anonymized.
- Active lease/booking/payment or dispute evidence moves only the affected category to RETAIN/HOLD and does not silently erase the property or account.
- Missing D1 representation for a Prisma business category prevents COMPLETED and produces an explicit inventory gap.
- Provider success followed by Worker crash is reconciled without duplicate or unsafe destructive calls.
- A stale worker whose lease was reclaimed cannot anonymize rows or perform R2 operations.
- Reactivation never restores old refresh sessions, marketing consent, scheduled publishing or previously removed listing visibility automatically.

This state machine and hold flow are design artifacts only. They do not add D1 tables, migrations, endpoints, Firebase calls, R2 bindings or cleanup execution. Product/legal approval remains required for the policy values and authority model.
