# YouTube OAuth refresh-token recovery journal

## Decision

Use a dedicated Cloudflare Durable Object namespace as the recovery journal for
provider-rotated YouTube refresh tokens. Do not put this journal in the same D1
database as the credential record: a D1 outage after Google's token endpoint
returns would make both the primary write and the supposed recovery write
unavailable.

This document records the design decision only. It does not configure a remote
Durable Object namespace, create staging resources, set secrets, deploy, or
change production resources.

## Threat and failure model

Google's refresh endpoint may return a replacement refresh token. Once that
response has been received, the Worker must assume the previous refresh token
may no longer be usable. The process can then fail before the replacement is
saved to D1. Worker memory is not durable across invocations, and retrying the
Google refresh request is not a valid recovery strategy.

The journal is a separate durable persistence boundary. It narrows the failure
window to failure of both the Durable Object write and the subsequent D1 update.
It cannot provide an absolute guarantee if the journal itself is unavailable
before the first successful journal write. In that case the service must fail
closed, must not return the access token, and must not blindly repeat refresh.

## Storage and isolation

- One Durable Object identity per credential, derived from a stable
  credential-specific name; do not use owner-supplied names.
- Each record is bound to both `ownerId` and `credentialId`.
- Store only an AES-GCM encrypted refresh-token envelope, immutable key version,
  audit event ID, creation time, expiry time and lifecycle state.
- Never store plaintext refresh tokens, OAuth access tokens, client secrets,
  encryption keys, provider response bodies or callback query values.
- Encrypt with the existing OAuth keyring and credential-specific associated
  data. Keep old key versions available until all journal records using them
  are resolved.
- Durable Object requests are made only through the Worker namespace binding;
  do not publish a public HTTP route for journal operations.
- Validate all fields and size limits at the Durable Object boundary. A record
  for one owner/credential must never be readable, replaceable or removable
  through a different owner/credential identity.

## Recovery protocol

1. Before calling Google, check the credential's Durable Object for an existing
   pending journal record.
2. If a pending record exists, validate its owner and credential binding,
   decrypt it in memory, and try to commit that exact envelope and its stable
   audit event ID to D1 using the existing compare-and-set operation.
3. If D1 confirms the credential envelope and matching success audit event,
   mark the journal record completed and remove its encrypted payload. Do not
   call Google during this recovery pass.
4. If no pending record exists, decrypt the current D1 credential and call
   Google's refresh endpoint once.
5. If Google returns a rotated refresh token, encrypt it immediately and write
   the encrypted envelope to the Durable Object before attempting the D1
   credential/audit transaction.
6. Only after the journal acknowledges durable storage, commit the exact
   envelope and stable audit ID to D1.
7. Confirm ambiguous D1 outcomes by reading back both the exact envelope and
   matching audit event. Once confirmed, complete and clear the journal.
8. Return the access token only after the credential state is durably confirmed
   in D1. If D1 is unavailable, retain the journal and return a safe failure.
9. If Google returns no rotated refresh token, retain the existing atomic D1
   timestamp/audit flow; no recovery journal record is needed.

## Idempotency and concurrency

- Each journal record has a random immutable operation ID and audit-event ID.
- Repeated writes for the same operation and identical encrypted envelope are
  idempotent.
- A different operation must not overwrite an unresolved pending record.
- D1 commit uses the original credential envelope as its compare-and-set
  condition. A conflict must not overwrite a newer credential.
- If D1 already contains the exact new envelope and matching audit event, the
  recovery worker treats the operation as committed and only clears the journal.
- If the D1 credential has changed to a different envelope, do not discard the
  journal automatically. Mark it conflicted for safe reconciliation; never
  replace the newer credential.
- A Durable Object serializes operations for its credential identity. All
  transitions must still validate operation IDs to reject stale callers.
- The persistent operation lock begins in `ACQUIRED` and cannot be released
  directly. The caller must explicitly transition the matching operation to
  `SAFE_TO_RELEASE` after proving its work is complete and durable; only then
  may it release the lock. A Worker interruption leaves the lock held. Do not
  add a lease timeout or automatically release a stale lock: after a provider
  refresh, a timeout could permit a second call while Google's previous token
  may already have rotated.
- Recovery and key rotation must share the same per-credential lock. Recovery
  is a separate invocation outcome: once a journal has been reconciled, return
  without starting another provider refresh or key rotation in that invocation.
  An unresolved lock without a recoverable journal remains fail-closed and
  requires controlled operator reconciliation or reauthorization.
- The lock is wired into the refresh, key-rotation, and disconnect
  orchestrators. Each path acquires and verifies the per-credential lock before
  sensitive work, re-reads durable state after acquisition, and releases only
  after an explicit `SAFE_TO_RELEASE` transition. Uncertain outcomes retain
  the lock for recovery. The Worker integration tests exercise refresh
  recovery, rotation recovery, disconnect exclusion, and interrupted safe
  release. This is prototype-level coverage; staging concurrency and crash
  behavior still require acceptance testing.

## Expiry and cleanup

A fixed short TTL must not silently delete an unresolved replacement token:
that could destroy the only usable refresh token. The record carries an
expiry/deadline for monitoring and recovery policy. Expiry transitions a
pending record to `EXPIRED_NEEDS_REAUTH`; the encrypted envelope remains
stored, remains visible only to the credential-scoped recovery path, blocks new
refresh/key-rotation journal writes, and cannot be completed as an ordinary
recovery. It is retained for controlled reauthorization or operator recovery.

Cleanup is allowed only after one of these conditions is verified:
- D1 contains the exact journal envelope and matching audit event; or
- the credential has been locally revoked/tombstoned and the journal is
  explicitly invalidated through the same credential-scoped Durable Object.

Expired or conflicted records remain encrypted and inaccessible to normal
refresh operations until reconciled. A separately authorized cleanup process
must preserve audit evidence and must never log envelope contents.

## Required Durable Object binding

The Worker prototype now declares the `YOUTUBE_OAUTH_RECOVERY_JOURNAL` binding,
exports the `YoutubeOAuthRefreshRecoveryJournal` class, and includes a Wrangler
`new_sqlite_classes` migration. The checked-in Wrangler configuration remains
local/prototype configuration; it does not prove that a remote staging
namespace exists or has been migrated. Creating or migrating remote staging
resources remains an approval-gated prerequisite. Do not deploy or create the
remote namespace until the staging resource owner explicitly approves it.

The binding is independent of D1 but shares the Worker deployment boundary.
Availability and durability assumptions must be verified against Cloudflare's
current Durable Objects platform behavior during staging acceptance.

## Implementation and test gates

- [x] Implement the Durable Object journal class, typed Worker binding, and
      local SQLite-class migration declaration.
- [x] Implement encrypted, owner/credential-bound pending-record write/read.
- [x] Implement idempotent completion and safe invalidation.
- [x] Recover pending records before any new Google refresh request.
- [x] Write journal before D1 when Google returns a replacement token.
- [x] Keep D1 CAS and audit-event persistence atomic.
- [x] Verify D1 outage after journal persistence; later invocation recovers
      without another Google call.
- [x] Verify journal unavailable before first write fails closed and returns no
      access token.
- [x] Verify ambiguous D1 commit is confirmed by exact envelope plus audit ID.
- [x] Verify owner mismatch, credential mismatch, replay, stale operation,
      conflicting pending operation and expired record retention without data loss.
- [x] Verify revoke/disconnect invalidates any pending journal record safely.
- [x] Verify the no-journal orphaned-refresh path revokes the local credential,
      writes a distinct audit event, and releases its lock only after the D1
      tombstone is confirmed; never retry Google's uncertain refresh token.
- [x] Verify key rotation can decrypt retained journal records and cleanup
      does not remove unresolved records.
- [x] Add Durable Object local integration tests and Worker runtime CI.
- [ ] Add the new binding/class migration and recovery procedure to the staging
      runbook; do not set staging secrets or deploy without authorization.

## Acceptance boundary

This journal improves recovery from a D1 outage only after the replacement
envelope has been durably accepted by the Durable Object. It cannot eliminate
the narrow interval between Google's response and the first successful journal
write. If that first journal write fails, no local system has the replacement
token; the safe behavior is to stop, not return the access token, and require
controlled reauthorization/recovery rather than repeating the provider call.
