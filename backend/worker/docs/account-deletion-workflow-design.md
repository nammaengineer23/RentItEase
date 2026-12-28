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
## Logical record model and D1 reconciliation (pre-SQL design, 2026-12-28)

This section defines the smallest coherent logical record set for the future workflow. These are conceptual records and field contracts, not SQL tables, migration names, or an implementation decision. The verified local D1 catalog is the source of truth for current runtime objects; Prisma-only business models are explicitly marked as not yet reconciled into Worker D1.

### Design principles

- A deletion request is a durable workflow aggregate, not a User deletion command.
- Deactivation and credential/session revocation happen promptly; retention assessment, provider reconciliation and data disposition progress independently.
- Workflow records, holds and media manifests must survive User and Property deletion/anonymization. Do not put cascading FKs from these records to User, Property or business rows.
- Store stable scalar identifiers and immutable snapshots. Optional source-row references are informational and must not be required for recovery.
- Never store plaintext Firebase/YouTube credentials, access tokens, refresh tokens, PKCE verifiers, full provider response bodies or unnecessary personal data in outbox payloads.
- Exact R2 object keys are server-captured from trusted rows, never supplied by the client. Record bucket identity as well as key.
- The outbox is delivery state; the event ledger is evidence. A mutable outbox row alone is not a sufficient audit trail.
- One account request may have many category decisions, holds, media manifest items and operations. All actions are idempotent and policy-versioned.

### Proposed logical records

#### 1. AccountDeletionRequest — durable request aggregate

Required fields:
- requestId: opaque immutable ID.
- subjectUserId: stable canonical User ID captured at request time; scalar, no User FK.
- requestedByUserId: actor ID; scalar snapshot. Admin-assisted requests also record authority and reason.
- requestKind: SELF_SERVICE or AUTHORIZED_ADMIN.
- status: ACTIVE/REQUESTED/DEACTIVATED/CANCELLED/COMPLETED/MANUAL_REVIEW.
- idempotencyKey: unique within subject and request scope.
- policyVersion: approved policy identifier pinned when accepted.
- requestedAt, deactivatedAt, completedAt, cancelledAt, updatedAt.
- identitySnapshot: minimum provider identifier needed for Firebase reconciliation (for example Firebase UID); protect it as restricted data.
- inventoryStatus and inventoryCompletedAt: distinguish complete inventory from missing schema/source coverage.
- summaryCode: safe API status; detailed evidence remains restricted.

Relationships:
- One request has many operations, decisions, holds/events, media manifest items and workflow events.
- subjectUserId and actor IDs are scalar snapshots, not cascading User FKs. Recovery must work after User is anonymized.
- At most one open request per subject under approved request semantics. Exact SQLite uniqueness implementation is deferred.
- Completed/cancelled requests are immutable history. A later distinct request/correction gets a new ID and policy version.

#### 2. AccountDeletionOperation — durable operation outbox item

Required fields:
- operationId, requestId, operationType (DEACTIVATE_LOCAL, REVOKE_APP_SESSIONS, DISABLE_FIREBASE_USER, REVOKE_FIREBASE_REFRESH_TOKENS, REVOKE_YOUTUBE_GRANT, STOP_PUBLICATION, UNPUBLISH_PROPERTY, INVENTORY_CATEGORY, APPLY_ANONYMIZATION, DELETE_MEDIA_OBJECT).
- targetType and opaque targetId for scoped operations; avoid embedding full source rows.
- idempotencyKey unique across request and operation target.
- status: PENDING, LEASED, RETRY_WAIT, SUCCEEDED, FAILED_REQUIRES_REVIEW, CANCELLED.
- attemptCount, maxAttempts, availableAt, leaseOwner, leaseExpiresAt, lastErrorCode, createdAt, updatedAt, completedAt.
- payloadVersion and minimal structured payload/reference; secrets and broad personal data are prohibited.
- policyVersion and optional retentionDecisionId/mediaManifestItemId scalar links.

Relationships and behavior:
- Many operations belong to one request; each may have append-only attempt/event rows.
- Outbox rows are independent of User, Property, media source and provider tables; only requestId is a required parent relationship.
- Lease acquisition is compare-and-set. Before side effects, recheck request state, policy version, holds, decision, due time and lease.
- Reconcile uncertain provider outcomes; a timeout is not proof the provider did nothing.
- Existing NotificationOutbox is not reusable: it is notification-specific, stores title/body/data, cascades from User/Notification, and has no identity-disable/revoke contract.

#### 3. AccountDeletionOperationEvent — append-only execution evidence

Fields: eventId, requestId, nullable operationId, eventType, outcome, occurredAt, workerOrActorId, attemptNumber, safeErrorCode, non-secret providerReference, and minimal sanitized evidence reference.

- Many events belong to one request and optionally one operation. No User/Property FK.
- Record claim, attempt, external confirmation, retry, conflict, manual review and completion without overwriting prior history.
- Existing AdminAuditLog is not a substitute: adminId may SET NULL and it does not provide request-scoped worker attempt/reconciliation history. YouTubeOAuthAuditEvent is provider-specific and owner-cascading.

#### 4. AccountRetentionDecision — category- or record-scope disposition

Fields: decisionId, requestId, categoryCode, scopeType, scopeId, disposition (RETAIN, ANONYMIZE, DELETE_AFTER, HOLD, MANUAL_REVIEW, NOT_APPLICABLE), reasonCode, policyVersion, decidedAt, notBefore, reviewAt, decidedBy, authorityReference, fieldMapVersion, executionStatus, optional supersedesDecisionId.

- One request has many decisions. A decision may authorize operations and govern media manifest items.
- scopeId is scalar, not a hard FK to a source row; decisions survive source anonymization/removal.
- Category decisions are defaults only. A narrower record-level HOLD/MANUAL_REVIEW overrides them.
- Missing source rows or absent D1 tables never imply NOT_APPLICABLE. Incomplete inventory produces an explicit inventory-gap/manual-review result.

#### 5. AccountRetentionHold — hold header, scope and events

Hold header fields: holdId, requestId, holdType (LEGAL, REGULATORY, INVESTIGATION, FRAUD, SAFETY, DISPUTE, CONTRACT, THIRD_PARTY_RIGHTS, OTHER_APPROVED), authorityType, authorityReference, reasonCode, createdBy, createdAt, reviewAt, releasedAt, releasedBy, releaseReasonCode, status.

Hold scope fields: holdScopeId, holdId, scopeType, scopeId, optional categoryCode, createdAt. One hold may cover multiple scopes; multiple holds may overlap one scope.

Hold event fields: holdEventId, holdId, eventType (PLACED, SCOPE_ADDED, SCOPE_REMOVED, REVIEWED, RELEASED, REINSTATED), actor/authority reference, timestamp, reason code and sanitized evidence reference.

- No FK to User, Property, Invoice or media source; scalar scope references survive cascades.
- reviewAt is a review prompt, not an expiry. A hold remains active until an authorized release event.
- Destructive action is blocked while any active matching hold exists.
- Release must not erase placement or prior scope history. Sensitive legal details stay in restricted evidence; user-facing responses expose only safe status.

#### 6. AccountDeletionMediaManifestItem — exact-key media inventory/disposition

Fields: manifestItemId, requestId, subjectUserId, propertyId, sourceType (PROPERTY_IMAGE, ORIGINAL_VIDEO, GENERATED_REEL, TEMPORARY_UPLOAD, RENDER_OUTPUT, OTHER_APPROVED), sourceRecordId, uploadIntentId, bucketBinding/bucket identity, immutable objectKey, objectVersion if applicable, contentType, byteSize, capturedAt, sourceStatus, publicationState, verified youtubePublicationId/youtubeUrl/youtubePublishedAt/publicationEvidenceRef, multipartSessionId, renderJobId, active-work indicators, metadata digest, retentionDecisionId, disposition, notBefore, status, attempts, lease fields, safe last error and deletedAt.

- One request has many manifest items; each item has one current governing decision and may match multiple active holds.
- No FK to User, Property, upload intent, reel, render job or multipart session. Capture scalar provenance so the instruction survives cascades.
- objectKey and bucket identity are immutable after capture. A corrected key creates a superseding item plus audit event; never silently retarget deletion.
- Manifest existence does not authorize deletion. Require approved DELETE_AFTER, due time, no active holds/live references/leases, canonical key validation and a current worker lease.
- Original videos and generated reels require type-specific publication/consent rules. Generic account cleanup must refuse those types until separate approved handlers exist.

#### 7. AccountDeletionWorkflowEvent — request-level state ledger

Fields: eventId, requestId, eventType, fromState, toState, actorType, actorId, reasonCode, policyVersion, occurredAt, correlationId and safe evidence reference.

- Append-only request narrative for request, deactivation, inventory completion/gap, decision, hold placement/release, manual review, reactivation, completion and cancellation.
- No User FK. This is not a replacement for security/admin audit tables.

### Relationship map

    User (canonical account; existing)
      | scalar subjectUserId only; no cascading FK
      v
    AccountDeletionRequest
      |-- 1:N AccountDeletionOperation
      |       |-- 1:N AccountDeletionOperationEvent
      |-- 1:N AccountRetentionDecision
      |       |-- 1:N authorized operations
      |       |-- 1:N governed media manifest items
      |-- 1:N AccountRetentionHold
      |       |-- 1:N AccountRetentionHoldScope
      |       |-- 1:N AccountRetentionHoldEvent
      |-- 1:N AccountDeletionMediaManifestItem
      |-- 1:N AccountDeletionWorkflowEvent

    Source rows (User, Property, media, OAuth, publication, financial, messages):
      scalar source IDs/provenance only; no cascading workflow references.

The request owns the workflow aggregate. Operation, decision, hold and manifest records require a parent relationship to the request with restrictive semantics (or equivalent repository enforcement). Child event/scope records may cascade only if the parent request is subject to a separately approved purge policy. Default design retains completed request evidence.

### Reconciliation against verified local D1 catalog

This comparison uses the isolated Wrangler local D1 catalog audit: 44 migration files applied, 51 tables, 53 FK constraints, 92 explicit/implicit indexes and zero FK violations. It does not assert remote/staging parity.

| Logical need | Existing D1 candidate | Reuse decision | Gap |
|---|---|---|---|
| Request aggregate | User.isActive, User.deletedAt | Reuse only as canonical access state. | No request identity, idempotency, policy version, actor, phase timestamps or independent evidence. |
| Firebase identity outbox | NotificationOutbox | Do not reuse. | Notification-specific content/status and User/Notification cascades; no provider operation contract. |
| Generic operation outbox | NotificationOutbox | Do not reuse. | User-facing title/body/data and delivery semantics; not independent of User. |
| Request/operation audit | AdminAuditLog, YouTubeOAuthAuditEvent | Do not reuse as workflow ledger. | Admin audit is generic/adminId SET NULL; OAuth audit is provider-specific/owner CASCADE. |
| Category decisions | None | New logical record required. | No request/category/scope, policy version, disposition, due time, field map or supersession. |
| Holds/scopes/events | None | New logical records required. | No scoped legal/investigation hold, multi-hold evaluation, authority/release workflow or immutable history. |
| Exact media manifest | PropertyMediaOrphanCleanupJob | Do not reuse as account manifest. | Queue is for expired pending upload intents; one unique uploadIntentId; executor is IMAGE-only; no publication/consent/retention snapshot. SQL permits ORIGINAL_VIDEO but that does not make executor policy generic. |
| Media recovery lease primitives | PropertyMediaMultipartSession, PropertyMediaMultipartPartClaim | Reuse operational patterns only. | These govern active multipart protocol, not account disposition or retention holds. |
| Property media provenance | PropertyMediaUploadIntent, PropertyImage, PropertyOriginalVideoAsset, PropertyGeneratedReel, PropertyReelRenderJob | Source inventory only. | Source rows are cascade-sensitive and do not preserve an independent deletion manifest. |
| Consent revocation | SocialMarketingConsent | Reuse existing consent domain operation. | Row cascades from User/Property; request ledger must snapshot revocation evidence. |
| OAuth grant/audit | YouTubeOAuthCredential, YouTubeOAuthAuthorizationSession, YouTubeOAuthAuditEvent | Reuse provider-specific revoke logic as an operation target. | Credential, authorization and owner audit rows cascade from User; independent outcome evidence is missing. Never copy encrypted token envelopes into outbox. |
| Publication evidence | PropertyGeneratedReel, YoutubePublicationAttempt | Reuse as source of verified facts before snapshot. | Cascade-sensitive; preserve required evidence before any destructive action. |
| Terms acceptance | PropertyTermsAcceptance | Reuse as source record. | Cascades from User/Property; retention decision/evidence must be independent. |
| Auth sessions/secrets | RefreshToken, PasswordResetToken, OtpCode, UserDevice | Reuse existing rows and auth logic for immediate invalidation. | Need atomic coordination and durable operation evidence; no reactivation/session-generation semantics. |
| Business/financial inventory | Prisma Booking, Lease, Invoice, Membership, PremiumListing, Conversation, Message, PropertyEnquiry | Do not infer D1 parity from Prisma. | Current Worker migration inventory does not establish these tables. Mark category UNSUPPORTED_SCHEMA/MANUAL_REVIEW until authoritative D1 representation exists. |
| External identity snapshot | User.firebaseUid | Capture minimum required UID before mutation. | No durable independent identity operation history; do not rely on User after anonymization. |

### Relationship and FK policy for later SQL review

- subjectUserId, actor IDs, source IDs, media source IDs, propertyId, Firebase UID and provider IDs are scalar provenance, not cascading FKs.
- AccountDeletionOperation, AccountRetentionDecision, AccountRetentionHold, AccountDeletionMediaManifestItem and request-level events require a parent relationship to AccountDeletionRequest with restrictive parent semantics.
- OperationEvent.operationId may be nullable for request-level events; when present, validate it belongs to the same request.
- HoldScope.holdId and HoldEvent.holdId belong to a hold; scope targets remain scalar. Validate hold/request consistency transactionally.
- Manifest retentionDecisionId is a logical relationship to a decision under the same request. Multiple active holds can match one item, so a single holdId column is insufficient.
- Unique constraints must cover request idempotency, one open request per subject, operation idempotency, and hold-scope/event identity. Exact SQLite index expressions and status checks are deferred.
- Every destructive action validates that request, decision, manifest item, operation and active hold scopes belong to the same request/subject. Never trust caller-supplied IDs alone.

### Open questions before SQL

1. Are completed request records retained indefinitely, for a defined period, or subject to a separate restricted purge workflow? This determines parent/child FK and purge semantics.
2. Can a subject submit another request after cancellation, completion, reactivation or policy change? This determines open-request uniqueness/versioning.
3. What is the authoritative D1 inventory source for Prisma business records not yet ported? Until then, completion is blocked by an explicit inventory gap.
4. May Firebase UID/provider identifiers be retained in restricted request records, and for how long?
5. What exact bucket/version identity and type-specific publication rules apply to images, original videos and generated reels?
6. Should request and operation events share one ledger with nullable operationId, or remain separate for retention/query isolation?
7. Who can place/release legal holds, at what scope granularity, and how long is hold audit retained?
8. How are policy versions managed when in-flight operations are leased?

No SQL, migration, Worker repository, endpoint, Firebase call, R2 binding or cleanup executor is created by this design section. Product/legal retention approval remains mandatory.


## Schema-review decision record (pre-migration, 2026-12-28)

Status: recommended engineering decisions for review. This is not legal/product approval and does not authorize SQL or implementation.

### Decision summary

| Topic | Recommended decision | Status |
|---|---|---|
| Parent request retention | Retain the request aggregate and workflow evidence; no ordinary cascade purge. A future purge requires a separate approved, auditable process. | Engineering default; duration needs legal approval. |
| Open-request uniqueness | At most one non-terminal request per subject. Cancelled/completed requests are terminal; a later request gets a new ID and idempotency key. | Engineering default; product confirmation required. |
| Event ledgers | Keep request-level workflow events and operation-attempt events as separate append-only ledgers. | Engineering decision. |
| Firebase identifier | Restrict and snapshot Firebase UID before account mutation; retain while provider work/reconciliation is unresolved, then minimize under an approved schedule. | Retention period requires legal/privacy approval. |
| Media versioning | Bind each manifest item to bucket identity, exact key and immutable captured fingerprint; never retarget an item. Capture provider version ID only if actually supported. | Engineering default; confirm bucket capability. |
| Hold authority | Separate placement, review and release authority. Review date never auto-releases. Legal holds require designated Legal/Privacy authority. | Authority matrix requires approval. |

### 1. Parent-record retention and FK semantics

Decision:
- AccountDeletionRequest is the durable parent aggregate. Its ID and immutable request facts are not deleted by ordinary account deletion, cancellation, completion or reactivation.
- Child operation, decision, hold, manifest and event records use restrictive parent semantics (ON DELETE RESTRICT if implemented as SQL FKs). They must not cascade-delete when User, Property or source rows change.
- Subject, actor, property, media and provider identifiers are scalar snapshots, not FKs to cascade-sensitive domain rows.
- No general request-purge endpoint or background purge operation is in scope.
- If law later requires workflow-evidence deletion, design a separate privileged, auditable purge workflow with its own holds, scope and non-identifying tombstone. Do not solve this by changing child FKs to CASCADE.

Reason: the request explains why access was disabled, which external operations were attempted, and how retention/media decisions were reached. Cascading it destroys evidence needed to explain disputed or incomplete outcomes.

Approval required: Legal/Privacy must approve retention duration and permitted identifying fields. Product must approve post-reactivation visibility of completed request history.

### 2. Open-request uniqueness and idempotency

Decision:
- Permit at most one open request per subjectUserId.
- Open states include REQUESTED, DEACTIVATED, MANUAL_REVIEW and any future retry/hold state while unresolved. A hold does not make a request terminal.
- CANCELLED is terminal only when cancellation is allowed before deactivation commits. COMPLETED is terminal only after all required operations, category decisions and evidence checks reach approved terminal outcomes.
- A later request after CANCELLED or COMPLETED gets a new requestId, idempotency key and pinned policy version. Never recycle a request.
- Caller idempotency is scoped to subject and request kind. Same key returns the original request. A different key while an open request exists returns that request or a stable conflict; it never creates a second aggregate.
- Enforce transactionally in D1. A partial unique index over subject and open states is preferred, with a compare-and-set check in request creation as defense in depth. Exact DDL is deferred.

Reason: one active aggregate prevents workers from making conflicting decisions about the same identity and media.

Approval required: Product confirms re-request after completion/reactivation and whether admin-assisted requests share the same uniqueness scope. Recommended default: subject-level uniqueness across self-service and admin-assisted requests.

### 3. Event-ledger separation

Decision: retain two append-only ledgers:
- AccountDeletionWorkflowEvent: request state transitions and policy, decision, hold and inventory milestones.
- AccountDeletionOperationEvent: operation claim, attempt, provider result classification, retry, reconciliation and terminal execution evidence.

Operation events carry requestId and optional operationId; repository validation ensures the operation belongs to that request. Request events may have no operationId. Do not combine both into one polymorphic table in the first migration.

Reason: the ledgers answer different questions and need distinct access, query and retention controls. Neither replaces AdminAuditLog; authorized human actions should also create the appropriate admin audit event correlated to the request.

Integrity: append corrections as compensating events; do not overwrite history. Store stable event codes, actor/worker, timestamps, attempt, correlation ID and sanitized evidence references only. Never store raw provider payloads, credentials, tokens or unnecessary personal data.

Status: engineering decision. Legal/Privacy still approves event retention and visibility.

### 4. Firebase UID and provider identifier retention

Decision:
- Capture Firebase UID from the authenticated canonical account before any mutation that could anonymize User. Never derive it from email or phone.
- Keep it only in a restricted request identity snapshot, not generic outbox payloads or user-visible status. Never store Firebase credentials, refresh tokens or raw provider responses.
- Retain UID while disable/revoke is pending, retryable, uncertain or under manual review. Missing UID is explicitly NOT_REQUIRED; do not reconstruct it.
- After disable and refresh-token revocation are independently confirmed and reconciliation is complete, mark UID eligible for minimization. Retain only for a legal/privacy-approved evidence period, then erase or use an approved non-reversible keyed reference if correlation is still necessary.
- A plain hash is not sufficient anonymization. Any keyed reference needs separately controlled key and rotation/retention design.

Reason: UID is needed to target the correct external identity during recovery; indefinite retention after confirmation is not justified by engineering alone.

Approval required: Legal/Privacy specifies post-confirmation duration, storage protection, reader roles and whether pseudonymous evidence is sufficient. Security confirms provider semantics and what counts as independent confirmation.

### 5. Media manifest identity and versioning

Decision: each manifest item represents one exact object incarnation, not a mutable pointer to “latest media”.
- Capture canonical bucket/account/environment identity, exact canonical object key, source type and scalar provenance, capture time, byte size, content type, and available checksum/provider metadata.
- Capture an immutable storage version/generation ID only if the configured bucket/API actually exposes a reliable identifier. Do not assume versioning support.
- Without such an ID, use the strongest available fingerprint (prefer cryptographic checksum; otherwise ETag plus size/content type and key). ETag alone is not a cryptographic content hash.
- Re-HEAD/reconcile immediately before any future delete. If key, bucket or fingerprint differs, object is unexpectedly missing, or source evidence conflicts, stop and mark MANUAL_REVIEW.
- Never retarget an existing item. A correction creates a superseding item and event.
- If one object is referenced by multiple source rows, preserve every source reference in a child reference record; deduplication must not discard provenance.
- Deletion requires an approved due DELETE_AFTER decision, no matching active hold, no live source/reference or active upload/render/publication lease, canonical key validation and a final fingerprint match.

Reason: a key alone does not prove that bytes at that key are the same bytes originally inventoried.

Approval required: confirm staging R2 bucket capabilities, fingerprint requirements and per-media retention rules. Original videos and generated reels remain separately gated; published reels require explicit policy and publication evidence.

### 6. Hold authority, scope and release

Decision:
- A hold has a durable header, independently addressable scopes and append-only events. Multiple holds may overlap; every applicable active hold must be released before destructive action.
- Scope types include whole request/account, category, record, property and media item. Scope IDs are scalar snapshots, not cascading FKs.
- reviewAt schedules review only; it never expires or releases a hold.
- Placement and release are separate authorized actions. Record actor, authority class, case/reference, reason, timestamp and sanitized evidence reference for each.
- Legal, regulatory and investigation holds may be placed/released only by designated Legal/Privacy authority or documented delegate. Ordinary support/admin roles may request review but cannot release these holds.
- Contract, payment, safety and third-party-rights holds require the designated domain owner, plus Legal/Privacy approval where the hold has legal effect.
- Never delete original placement/scope history. Narrowing or release is a new event. Reinstatement requires fresh authority evidence.
- Before every irreversible anonymization or media deletion, recheck all matching active scopes and authority under the current lease. A newly placed hold blocks a waiting worker.

Reason: generic admin authority is insufficient for legal preservation; separation of duties prevents accidental or unauthorized destruction.

Approval required: Product/Legal names authority roles, delegates, evidence requirements, emergency placement path, release quorum, review cadence and hold-event retention. Until approved, hold release remains disabled in implementation; unresolved cases go to manual review.

### D1 reconciliation and migration-readiness outcome

The isolated local D1 catalog remains unchanged and has no request, account-operation, category-decision, hold or account-media-manifest tables. Existing candidates remain source records or reusable operational patterns only:
- User and RefreshToken support canonical account/session state, not the request aggregate.
- NotificationOutbox is notification-only, not an identity-operation queue.
- AdminAuditLog and YouTubeOAuthAuditEvent do not replace the two workflow ledgers; the latter is owner-cascading.
- PropertyMediaOrphanCleanupJob is an IMAGE-only orphan queue, not an account manifest.
- PropertyMediaMultipartSession/part claims provide lease/recovery patterns, not retention authorization.
- Property, OAuth, publication, terms and media rows are cascade-sensitive source inventory and must be snapshotted before any future source mutation.
- Prisma-only bookings, leases, invoices, memberships and conversations remain an explicit inventory gap until authoritative D1 representation is verified. Missing D1 tables must block completion, not imply empty categories.

### Approval gates before any migration proposal

1. Legal/Privacy approves retention periods and field-level anonymization/deletion for every category, including request/event/hold evidence and Firebase UID.
2. Product approves repeat-request behavior, completion semantics, self-service/admin parity and user-visible status.
3. Legal/Privacy approves hold authority/release matrix, emergency placement and any multi-approver rule.
4. Security confirms Firebase disable/revoke semantics, UID access restrictions and reconciliation evidence.
5. Storage owner confirms staging bucket identity, version/fingerprint capabilities and media-specific safeguards.
6. Engineering verifies authoritative D1 coverage for every Prisma business category; unsupported categories remain blocking.
7. Data governance approves event-ledger access/retention and any future workflow-evidence purge process.

Until these gates are approved, this is a proposed design baseline only. No SQL, migration, schema file, endpoint, Worker operation, Firebase call, R2 binding or production mutation is created or authorized.


## Prisma-to-Worker-D1 account data coverage audit (2026-12-28)

Scope: source-level comparison of the current `backend/prisma/schema.prisma` model declarations against the 44 SQL migration files under `backend/worker/migrations`. Selected migration definitions were inspected for canonical User, Property, authentication, audit, notification, favorites/reviews and visits/enquiries. The prior isolated local D1 catalog run confirms the migration directory was applied locally, but this is not a remote/staging catalog inspection. A model name absent from the migration history is treated as NOT VERIFIED IN D1, not as proof that no equivalent representation exists anywhere.

### Coverage relevant to account disposition

| Prisma model/category | Worker D1 status from migration source | Account-deletion implication |
|---|---|---|
| User, RefreshToken, PasswordResetToken, OtpCode | Present in canonical migrations 0011 and 0015 | Existing account/session source. No request workflow or independent identity outbox. |
| UserSettings, AppFeedback, UserDevice, Notification | Present in 0013/0014 | User-linked rows are cascade-sensitive; apply only approved field-level disposition. |
| AdminAuditLog | Present in 0016; admin FK is SET NULL | Existing audit evidence, but not a request/operation event ledger. |
| Property, PropertyAmenity, Amenity | Present in 0012/0017 | Property owner FK cascades from User; archive/unpublish and snapshot before any source mutation. |
| PropertyTermsAcceptance, PropertyImage | Present in 0018/0019 | Both are property/user lifecycle-sensitive; preserve terms evidence and exact media provenance. |
| Favorite, Review | Present in 0021 | User and Property FKs cascade; require independent retention/anonymization decisions. |
| PropertyVisit, PropertyEnquiry | Present in 0022 | User and Property FKs cascade; visit has tenant identity, enquiry has sender identity. |
| NotificationOutbox, NotificationOutboxDelivery | Present in 0024 | Notification delivery only; both have cascade relationships and must not be repurposed as account outbox. |
| SocialMarketingConsent | Present in 0029 | Revoke consent promptly; preserve a minimal independent evidence record before any cascade-sensitive removal. |
| PropertyMediaUploadIntent, PropertyOriginalVideoAsset, PropertyGeneratedReel, upload intents, render jobs, OAuth credentials/sessions/audit, publication attempts | Present in migrations 0025-0035 | Source-of-truth media/publication inventory exists but includes cascade-sensitive records. Preserve evidence before any future source mutation. |
| PropertyMediaOrphanCleanupJob, multipart sessions/parts/claims | Present in 0036-0043 | Existing media recovery infrastructure only; not account-retention decisions or a general media manifest. |

### Prisma models not represented by a corresponding canonical table in the inspected Worker migration set

The following account-related/business models exist in the Prisma schema but were not found as corresponding canonical D1 table migrations in the inspected migration history:

- Booking
- Invoice
- MembershipPlan
- Membership
- PremiumListing
- Lease
- Payment
- RazorpayWebhookEvent
- Conversation
- Message

These are material blockers. They may contain financial, contractual, tenant/owner, payment, communication or dispute evidence. Account deletion must not be marked complete, and no related records may be assumed absent, until their authoritative D1 representation and retention policy are verified.

The following additional Prisma models were also not matched to canonical D1 migrations in the inspected set and require an explicit scope decision if they can contain or identify account activity:
- SocialMediaPost
- SocialMediaAuditEvent
- SocialMediaSetting
- SocialCampaign
- SocialAccountConnection
- SocialAnalyticsSnapshot

Some Worker D1 tables are intentionally Worker-specific (for example YouTube OAuth/publication and media multipart/recovery tables) and therefore do not appear as same-named Prisma models. They were audited separately in the preceding migration inventory. Similar purpose or naming is not enough to claim semantic parity.

### Important interpretation limits

1. This is a model/migration-source comparison, not a complete row-level data inventory or a live staging D1 query.
2. The presence of a Prisma model does not prove production PostgreSQL data has been migrated into D1.
3. A similarly named Worker table does not prove equivalent fields, lifecycle semantics, indexes, constraints or retention behavior.
4. A category may be marked NOT_APPLICABLE only after authoritative inventory confirms there are no relevant rows and the category is in scope. Missing schema or connector access means INVENTORY_GAP / MANUAL_REVIEW.
5. Before migration design, engineering must map each missing model to an explicit decision: port to D1, retain in an authoritative external system with a verifiable adapter, or exclude from the D1 account workflow with a documented and approved rationale. No category may silently disappear from the completion gate.

### Result

The current Worker D1 schema is not yet a complete account/business-data inventory for the Prisma domain. The immediate next prerequisite is a model-by-model ownership and data-location reconciliation for the ten financial/contract/conversation models above, followed by the six social models. This audit proposes no schema additions and does not authorize a migration.


## Ten-model authoritative data-location reconciliation and disposition (2026-12-28)

### Evidence boundary

The current Prisma datasource is PostgreSQL via `DATABASE_URL`. The NestJS service implementations for booking, lease, payment, invoice, membership, premium listing and chat call Prisma models directly; the application therefore treats PostgreSQL as its current application persistence layer for these records. Payment order creation additionally calls the Razorpay API, so payment state is split between the internal database mirror and Razorpay's external transaction system. The Worker D1 migration history has no canonical tables for the ten models below.

This is a source/configuration audit, not a live query of PostgreSQL, Razorpay, Cloudflare D1 or production rows. It establishes where the code is designed to persist data, not whether production contains rows or whether a cutover/migration has already copied them. No production credentials or provider accounts were queried.

### Per-model disposition

| Model | Current authoritative location evidenced by code | External dependency / data role | Recommended target and disposition |
|---|---|---|---|
| Booking | PostgreSQL through NestJS Prisma `BookingService` | Internal rental workflow; linked to Property, tenant, visit, payment and lease | **Migrate to Worker D1.** Preserve booking lifecycle, parties, amount snapshots and relationships. |
| Invoice | PostgreSQL through NestJS Prisma `InvoicesService` | Internal invoice records linked to user/payment; invoice numbering and status are app-managed | **Migrate to Worker D1.** Preserve issued invoice identity, amount/tax/status and payment linkage; apply financial retention policy. |
| MembershipPlan | PostgreSQL through NestJS Prisma `MembershipService` | Internal product/catalog configuration | **Migrate to Worker D1.** Keep historical plan terms/version snapshots for memberships; do not rewrite old membership terms when a plan changes. |
| Membership | PostgreSQL through NestJS Prisma `MembershipService` | Internal entitlement/billing lifecycle; can gate premium listing | **Migrate to Worker D1.** Retain entitlement and billing evidence under approved schedule; revoke active entitlement on account deactivation without deleting history. |
| PremiumListing | PostgreSQL through NestJS Prisma `PremiumListingsService` | Internal property promotion lifecycle linked to property, membership and plan | **Migrate to Worker D1.** Deactivate future promotion on account closure; preserve past billing/entitlement evidence and property reference snapshots. |
| Lease | PostgreSQL through NestJS Prisma `LeaseService` | Contractual rental record linked to booking, property and tenant; records dates, rent, deposit, signedAt and status | **Migrate to Worker D1.** Treat active/ended lease as a retention hold candidate; never cascade-delete or anonymize contract evidence without approved legal policy. |
| Payment | PostgreSQL through NestJS Prisma `PaymentsService` | Razorpay order/payment IDs and status; provider API creates orders and verifies payment signature/webhook events | **Migrate internal payment mirror to Worker D1; retain Razorpay as external payment-system authority.** Reconcile D1 payment rows with Razorpay for capture/refund/dispute state. Never treat D1-only status as proof of settlement. |
| RazorpayWebhookEvent | PostgreSQL through Prisma webhook persistence (model introduced by migration `20261003060000_add_razorpay_webhook_events`) | Razorpay is the webhook sender; event ID/idempotency and processing outcome are internal durable evidence | **Migrate webhook inbox/idempotency ledger to Worker D1.** Verify webhook signature before durable acceptance; preserve event ID, event type, received time, processing state and sanitized references. Do not retain raw sensitive payload indefinitely. |
| Conversation | PostgreSQL through NestJS Prisma `ChatService` | Internal owner/tenant/property communication | **Migrate to Worker D1.** Preserve participant and property references independently of User/Property cascades; apply field-level anonymization and legal/dispute holds. |
| Message | PostgreSQL through NestJS Prisma `ChatService` | Internal communication content, sender identity, read/edit/delete metadata | **Migrate to Worker D1.** Preserve only where policy/contract/dispute requires; otherwise apply approved content redaction/anonymization. Do not treat soft-delete as erasure. |

### Disposition decision

**Recommended: migrate all ten internal application records to Worker D1 as part of the backend cutover. Do not explicitly exclude any of the ten from account-deletion coverage.**

Rationale:
- The selected NestJS services are PostgreSQL/Prisma-backed, and no canonical Worker D1 migrations were found for these models.
- Booking, lease, payment, invoice, membership and premium-listing state participates in core marketplace behavior; leaving it only in the retired NestJS/PostgreSQL path would split account lifecycle and business authorization across backends.
- Conversation and message records are account-related personal data and must be included in the same account inventory even if the product later chooses a shorter retention or anonymization policy.
- Razorpay remains the external payment provider and source for provider-side payment facts. That does not justify excluding the internal Payment or RazorpayWebhookEvent mirror: D1 must persist the app's durable mapping, idempotency and reconciliation evidence.

### Migration ordering and dependency requirements (not SQL)

1. Establish the authoritative PostgreSQL source, actual row counts and cutover/export plan before migration; current source code alone cannot prove production data location or completeness.
2. Port the related booking/payment/invoice/lease graph with stable IDs and explicit relationship mapping. Do not create orphaned payment, invoice or lease records.
3. Port membership plans before memberships; preserve plan terms/version snapshots; port premium listings with membership and property references.
4. Port conversation parents before messages; preserve participant IDs and sender IDs as historical scalar references where account erasure must not cascade content unexpectedly.
5. Port Razorpay webhook idempotency and payment reconciliation. Verify webhook signature and duplicate/replay behavior; reconcile provider-side order/payment/refund/dispute status before declaring cutover complete.
6. Make account-deletion category assessment aware of active booking, lease, payment, invoice, membership, premium listing, conversation and message states. Unknown, inconsistent or unreconciled state must block completion.
7. Do not dual-write casually. Any transition period needs an explicit single-writer authority, idempotent replication, reconciliation reports and rollback criteria. Do not allow NestJS PostgreSQL and Worker D1 to independently mutate the same lifecycle state.

### Open evidence needed before implementation

- Confirm production `DATABASE_URL` currently points to the authoritative PostgreSQL database and identify the managed host/project without exposing credentials.
- Capture per-model row counts, null/orphan checks, FK integrity and recent-write watermark from a read-only source snapshot.
- Confirm Razorpay account/environment, webhook configuration, event retention and available reconciliation APIs; do not share or log secrets.
- Verify whether any Worker route or deployed staging system already persists these entities outside the migration directory. Source migration absence is not a live environment check.
- Product/legal must still approve retention periods, anonymization fields, financial/contract retention, communication retention, and deletion completion criteria.

### Outcome

The model-level disposition is no longer “unknown”: all ten are recommended for D1 migration, with Razorpay remaining the external payment authority and D1 holding the internal application ledger/inbox. The actual production row location and volume remain unverified until a read-only inventory is authorized and performed. This is a design decision record only: no migration, SQL, data copy, provider call, production read, or infrastructure change was performed.
\n

## Six-model social-media data-location and provider reconciliation (2026-12-28)

### Evidence boundary and current persistence

The Prisma datasource is PostgreSQL via `DATABASE_URL`. The NestJS social-media services use Prisma for social posts, settings, analytics snapshots, audit events and account connections. The legacy `SocialCampaign` model exists in the Prisma schema, but no use of that model was found in the inspected social-media module paths; its `propertyId Int` also differs from the canonical string property IDs used by current Worker/Prisma Property records. This is source inspection only, not a database row-count query or a claim that the model has no rows.

Worker D1 already has a partial social/publication subsystem:
- `SocialMarketingConsent` migration 0029, including owner/property scope, version, consent/revocation timestamps and prepared content metadata.
- `YouTubeOAuthCredential`, `YouTubeOAuthAuditEvent` and `YouTubeOAuthAuthorizationSession` migrations 0031-0033, with encrypted credential envelopes and one-time authorization state.
- `YoutubePublicationAttempt` migration 0034, an idempotent attempt record for generated-reel YouTube publishing.
- `PropertyGeneratedReel`, `PropertyOriginalVideoAsset` and render-job tables/migrations for media provenance and YouTube publication metadata.
- Worker consent routes and D1 stores; YouTube OAuth, publication, confirmation and reconciliation code.

These Worker records are not one-to-one replacements for the six Prisma models. In particular, YouTube OAuth audit/attempt rows are not general social-media audit events or scheduled social-post rows.

### Per-model disposition

| Prisma model | Current location and observed use | Worker/provider coverage | Decision |
|---|---|---|---|
| SocialMediaPost | PostgreSQL / Prisma. NestJS creates idempotent posts, schedules them, claims/retries publication, records external IDs and published timestamps. | No canonical D1 social-post queue/table or general multi-platform scheduler found. YouTube publication attempts cover generated-reel upload only; they do not replace per-platform post state. | **Migrate to D1.** Port post state, schedule time, idempotency, attempts/leases, provider IDs/URLs, status and consent/property references. |
| SocialMediaAuditEvent | PostgreSQL / Prisma. Social service records post creation/scheduling/publication/analytics and consent-related actions. | YouTubeOAuthAuditEvent is limited to YouTube credential lifecycle; publication attempts are operational state, not the general admin/owner social audit ledger. | **Migrate to D1.** Keep a general append-only social audit stream with actor, property, event type, post reference and minimized details. |
| SocialMediaSetting | PostgreSQL / Prisma. Stores the `marketing` JSON settings row; runtime derives provider-enabled flags from environment credentials and forces `automaticPublishing: false`. | No matching general D1 settings table. Worker feature gates/config are environment-level, not a semantic replacement for editable marketing settings. | **Migrate safe settings to D1.** Store only non-secret product configuration and version it; keep credentials, API keys and secret toggles out of JSON settings. Preserve the current generate-only/automatic-publishing-off safety default. |
| SocialCampaign | PostgreSQL / Prisma schema model. Legacy shape has integer `propertyId`, status/template/caption/hashtags/video/deep-link/QR/schedule/published fields. No use was found in the inspected active social-media service/controller paths. | No corresponding D1 campaign table or Worker campaign workflow found. | **Exclude from the new operational D1 workflow only with explicit Product approval.** First perform a read-only PostgreSQL row/reference inventory. If rows exist, preserve/export them to an approved read-only archive or map them to SocialMediaPost; do not drop or silently discard them. If Product confirms zero live use and approves retirement, mark excluded with that approval evidence. |
| SocialAccountConnection | PostgreSQL / Prisma. NestJS stores encrypted access/refresh tokens (AES-256-GCM using `SOCIAL_ACCOUNT_ENCRYPTION_KEY`), account IDs/names, expiry and active state. YouTube provider reads this connection, with an environment refresh-token fallback; Instagram/Facebook also have environment-token configuration paths. | Worker D1 has a dedicated encrypted YouTube credential vault/OAuth lifecycle. No equivalent Worker Instagram/Facebook account-connection/token lifecycle found. YouTubeOAuthCredential is not a general Meta connection registry. | **Migrate connection metadata and supported credential lifecycle to D1, but do not copy legacy ciphertext blindly.** Re-authorize/reconnect provider accounts into a Worker-owned encrypted credential vault using the Worker keyring. Reuse the existing YouTube OAuth records; add equivalent Meta support only when provider OAuth, scopes, rotation, remote revocation and recovery are implemented. Provider remains authority for account identity, granted scopes and token validity. |
| SocialAnalyticsSnapshot | PostgreSQL / Prisma. Stores time-stamped per-post platform metrics (impressions, clicks, likes, shares, leads); current service records snapshots and aggregates them for admin analytics. | No matching general D1 analytics snapshot table. External platform APIs are the source of raw platform engagement metrics; the snapshot is the application's historical observation. | **Migrate to D1.** Preserve capturedAt, platform, post linkage and source/provenance; distinguish provider-reported metrics from internally attributed clicks/leads and never imply the snapshot is the provider's canonical ledger. |

### Consent and publication history crosswalk

Owner marketing consent is already represented in Worker D1 by `SocialMarketingConsent` (0029), and the Worker owner-consent route enforces property ownership. Preserve consent version, consentedAt and revokedAt as evidence. Consent revocation must stop future work: the NestJS implementation cancels pending/ready/failed posts, while the Worker render queue and YouTube publication path must continue to check current consent at claim and immediately before irreversible provider publication. Do not assume the consent row alone cancels already-claimed external uploads; those require reconciliation/manual review.

Publication history is split by platform:
- **YouTube Worker path:** generated-reel asset metadata, `YoutubePublicationAttempt`, confirmed publication metadata and reconciliation state already exist in D1. Retain provider video ID/URL, confirmed processing/privacy evidence and publication timestamps. Do not duplicate this history into a second generic post row without a stable cross-reference.
- **YouTube legacy NestJS path:** `SocialMediaPost.externalId` and `publishedAt` are PostgreSQL records. Reconcile these with D1 YouTube asset/attempt records by provider video ID, asset and property before cutover; do not assume all old posts have Worker-generated asset counterparts.
- **Instagram/Facebook:** provider APIs own the actual remote posts and their current state. The legacy PostgreSQL `SocialMediaPost` is the internal record of intent/result (externalId, URL/video reference, status and publishedAt). Port it to D1 and retain the provider IDs/URLs needed for reconciliation. No Worker Meta publishing implementation was found in the inspected Worker social-media paths.

The old NestJS social media storage service uses Firebase Storage for prepared videos. The Worker media architecture uses private R2 for property media and generated reels. Treat media object migration and publication reconciliation as a separate manifest-driven process; never infer that a social post can be deleted because a provider URL exists, or delete a prepared/original video before the confirmed publication and retention rules permit it.

### Scheduler and operational ownership decision

The legacy NestJS scheduler is enabled only when `SOCIAL_SCHEDULER_ENABLED=true`; it polls due posts every minute and performs daily orphan-video cleanup. The Worker scheduled handler currently processes notification outbox and explicitly gated property-media multipart recovery; no general social-post scheduler is wired there. The Worker render-job queue is a rendering queue, not a scheduled provider-publication queue.

For the Workers + D1 target, **Worker D1 must become the single writer for post scheduling, claims, retries, publication outcomes and audit history**. Do not run the NestJS poller and a future Worker poller concurrently against the same provider posts. Keep automatic publishing disabled by default; scheduled posts should only execute after explicit admin scheduling, active owner consent, platform connection validity and the existing publication safety gates. A cutover needs a single-writer switch, lease/idempotency reconciliation and a pause/rollback plan.

### Account-deletion disposition

- Revoke owner marketing consent and stop new render/schedule/publish work promptly.
- Revoke/disconnect provider credentials through provider-supported flows where authorized; remove local encrypted credential material only after remote revocation outcome is recorded or a documented unresolved/manual-review state is retained.
- Preserve minimal publication IDs, consent evidence, audit evidence and campaign/post financial or dispute references for the approved retention period.
- Apply approved anonymization to actor/owner identifiers and content fields; do not cascade-delete audit/publication evidence with User or Property.
- Keep media disposition linked to the exact asset/object incarnation and publication evidence. No generic R2 or Firebase deletion is authorized by this reconciliation.

### Approval and verification gates

1. Product approves retiring `SocialCampaign` from the active system, after a read-only row/reference inventory; until then it remains an inventory blocker, not a silently excluded category.
2. Security approves Worker credential vault/key rotation, provider reauthorization, scope minimization, remote disconnect/revocation and token-erasure evidence for Meta and YouTube.
3. Product confirms which social settings are editable, which are deployment safety controls, and confirms automatic publishing remains disabled unless separately approved.
4. Engineering reconciles every legacy `SocialMediaPost` publication with provider IDs and Worker YouTube assets/attempts; unresolved or ambiguous provider outcomes remain manual review.
5. Product/Legal approves retention/anonymization of consent evidence, social audit events, post captions/media references, analytics snapshots, account connection metadata and provider publication evidence.
6. Engineering performs read-only PostgreSQL row counts, orphan/reference checks and a Firebase prepared-video inventory before designing any data or media migration.
7. Confirm Worker Meta provider support and a single scheduler owner before disabling the NestJS service; no overlapping pollers or dual writers.

### Outcome

Recommended target: migrate SocialMediaPost, SocialMediaAuditEvent, SocialMediaSetting (non-secret fields), SocialAccountConnection (through fresh provider authorization and a Worker credential vault) and SocialAnalyticsSnapshot to D1. Reuse the existing Worker YouTube OAuth/publication/consent/media tables where their semantics match; do not duplicate them. SocialCampaign is a candidate for approved retirement/exclusion, but exclusion is **not yet authorized** and remains blocked on Product approval plus a read-only source-row inventory.

This is a source-level reconciliation only. No live PostgreSQL/Firebase/provider query, data copy, token exchange/revocation, D1 migration, scheduler change, publication or media deletion was performed.

