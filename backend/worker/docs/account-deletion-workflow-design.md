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

## Implementation gates

Do not implement until product/legal approves record-level retention and anonymization; product chooses Firebase disable/revoke and cancellation/reactivation semantics; media owner approves original-video and generated-reel retention; D1 schema inventory is reconciled with current media/social tables and foreign keys; and recent-auth/API authorization requirements are agreed.

After approval, implement separately: D1 schema and repository tests; request transaction and refresh-race tests; Firebase outbox with fake provider; retention classification; media manifest capture; then a separately gated exact-key executor. No production enablement is implied by merging these steps.
