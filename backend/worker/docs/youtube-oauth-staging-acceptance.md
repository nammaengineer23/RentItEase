# YouTube OAuth staging acceptance

This runbook is the Phase 1 acceptance gate for the Cloudflare Workers + D1
YouTube connection flow. It is a checklist, not authorization to deploy or
change any Cloudflare, Google, Firebase, or production resource.

## Safety boundary

- Use a dedicated staging Worker, staging D1 database, and staging Google OAuth
  client. Do not point this test at production D1, production OAuth credentials,
  or the production API.
- Do not run a remote migration, set Worker secrets, deploy, change DNS, or
  modify Google Cloud settings until the staging resource owner explicitly
  authorizes that operation.
- Never paste OAuth client secrets, encryption keys, access tokens, refresh
  tokens, authorization codes, or full callback URLs containing `code` or
  `state` into GitHub, issues, logs, chat, or test evidence.
- Keep `PROTOTYPE_TEST_MODE` unset/false in any externally reachable
  environment. The synthetic test routes must remain unavailable.
- The OAuth callback is public by design; the one-time state is its capability.
  Do not add an owner ID or PKCE verifier to callback parameters. The Worker
  route is exactly `/oauth/youtube/callback`.

## Worker configuration contract

The Worker reads these bindings/secrets for the OAuth flow:

| Name | Type | Purpose |
| --- | --- | --- |
| `YOUTUBE_OAUTH_CLIENT_ID` | Secret or non-public binding | Google OAuth client ID |
| `YOUTUBE_OAUTH_CLIENT_SECRET` | Secret | Server-side authorization-code exchange |
| `YOUTUBE_OAUTH_REDIRECT_URI` | Binding | Exact HTTPS callback URI registered with Google |
| `YOUTUBE_OAUTH_ENCRYPTION_KEYRING` | Secret | JSON map of key versions to base64 AES-256 keys |
| `YOUTUBE_OAUTH_ACTIVE_KEY_VERSION` | Binding | Key version used for new encrypted records |
| `FIREBASE_PROJECT_ID` | Binding | Firebase project used by application authentication |
| `DB` | D1 binding | Staging D1 database containing migrations through 0035 |

The OAuth routes also require a working authenticated application session.
The Worker code reads the following authentication configuration; stage
independent values and never reuse production secrets:

| Name | Type | Staging requirement |
| --- | --- | --- |
| `JWT_ACCESS_SECRET` | Secret | Required for issuing/verifying app access sessions |
| `JWT_REFRESH_SECRET` | Secret | Required for app login and refresh-session handling |
| `FIREBASE_PROJECT_ID` | Binding | Must identify the staging Firebase project used for identity verification |
| `FIREBASE_WEB_API_KEY` | Binding | Required by the Worker’s strict Firebase bearer middleware for account-status/revocation checks; use the staging project's key |

Generate independent high-entropy JWT secrets for staging. Do not reuse the
production JWT signing secrets. Validate the chosen Flutter sign-in path
against the staging Firebase project before starting YouTube OAuth acceptance. The YouTube start route itself authenticates with the RentItEase application JWT and resolves an active canonical OWNER/ADMIN account; do not send a Firebase ID token in place of that application session. Firebase project ID and Web API key are needed by the Firebase bearer-authentication path that establishes and validates the app identity.

The keyring JSON format is `{"v1":"<base64-encoded-32-byte-key>"}`, with
`YOUTUBE_OAUTH_ACTIVE_KEY_VERSION=v1`. Generate a fresh key using a trusted
secret-generation mechanism and store it only as a Worker secret. Preserve old
key versions when rotating keys because existing credentials and authorization
sessions may still reference them. Never commit actual values or generated
secrets.

The current checked-in `backend/worker/wrangler.jsonc` is a local prototype
configuration with a placeholder D1 database ID. It is not staging
configuration and must not be used for a remote deployment.

## Google Cloud Console prerequisites

For the dedicated staging OAuth client:

1. Enable YouTube Data API v3 in the staging Google Cloud project.
2. Configure the OAuth consent screen and add only approved staging testers
   while the app is in testing mode.
3. Create a Web application OAuth client.
4. Register the exact value of `YOUTUBE_OAUTH_REDIRECT_URI` as an authorized
   redirect URI. It must be HTTPS and must match byte-for-byte.
5. Keep the client secret server-side in the Worker secret store.
6. Set `YOUTUBE_OAUTH_REDIRECT_URI` to the staging Worker HTTPS origin plus the
   exact `/oauth/youtube/callback` path. Do not include a query string or
   fragment. Register that exact URI in the staging OAuth client; never use
   the production hostname.
7. Confirm the client is allowed to request these scopes:
   - `https://www.googleapis.com/auth/youtube.upload`
   - `https://www.googleapis.com/auth/youtube.readonly`

The implementation requests offline access and consent so Google can issue a
refresh token. A successful token response without a refresh token is treated
as an incomplete connection and requires a fresh consent flow.

## Preflight checks

Before a real-account test, an operator must record the staging environment
identity (Worker name, hostname, D1 database name/ID, Google Cloud project and
OAuth client identity) in the restricted staging change record. Do not record
secret values.

- [ ] Confirm the hostname is staging-only and does not route production API traffic.
- [ ] Confirm the Worker is configured with the staging D1 binding.
- [ ] Confirm D1 migrations 0031 through 0035 are applied to staging, including publication-attempt and orphaned-refresh-recovery audit schema.
- [ ] Confirm all five YouTube OAuth variables are configured in the staging Worker.
- [ ] Confirm the active key version exists in the keyring and all retained key
      versions needed by existing staging records remain available.
- [ ] Confirm `FIREBASE_PROJECT_ID` identifies the staging Firebase project.
- [ ] Confirm `FIREBASE_WEB_API_KEY` is the matching staging project's Web API key; the strict Firebase bearer middleware requires both values to verify tokens and check account status.
- [ ] Confirm `PROTOTYPE_TEST_MODE` is not true.
- [ ] Confirm the exact callback URI is `https://<STAGING_WORKER_HOST>/oauth/youtube/callback`, has no query or fragment, and matches the staging Google Console registration byte-for-byte.
- [ ] Confirm Worker logs and analytics do not record query strings or token
      request/response bodies for the OAuth callback.

## Callback response and URL hygiene

The callback returns a minimal generic HTML page. A nonce-bound inline
script immediately replaces the current history entry with the callback path,
removing the Google `code`, OAuth `state`, and any denial query from the
address bar and that history entry. The page contains no provider-controlled
text, tokens, owner identifiers, external resources, or app deep links.
Flutter continues to detect the browser round-trip through its existing
app-resume lifecycle and fetches the authoritative connection status.

This client-side cleanup does not erase copies already captured by browser
extensions, endpoint security software, proxies, or account-level Cloudflare
request logs/Logpush. Before real-account acceptance:

- [ ] Confirm Cloudflare request logging/Logpush does not retain callback query
      strings; if it does, exclude or redact the callback query component.
- [ ] Do not copy, screenshot, share, or attach the callback URL to tickets,
      chat, analytics, or test evidence.
- [ ] Use a dedicated staging browser profile and close the callback tab after
      completion.
- [ ] Verify the address bar and current history entry contain only the clean
      callback path after the page script executes.
- [ ] Verify no-store, no-referrer, nonce-restricted script CSP, nosniff, and
      frame-denial headers.

## Real-account acceptance

Use a dedicated staging Google account and a staging RentItEase OWNER account.
Record pass/fail and sanitized evidence only.

1. Sign in to the staging Flutter app as an active OWNER.
2. Open YouTube connection and confirm the initial status is disconnected.
3. Start connection. Confirm the Worker returns an authorization URL and an
   expiry, with `Cache-Control: no-store` and `Pragma: no-cache`.
4. Confirm Google displays the expected staging OAuth client and requested
   YouTube scopes.
5. Approve consent and allow Google to redirect to the exact staging callback.
6. Confirm the callback reports connected with channel ID/title only.
7. Return to the app. Confirm app-resume refresh fetches connection status once
   and the expected channel appears.
8. Reload the screen and confirm the connection remains present without
   exposing access tokens, refresh tokens, ciphertext, IVs, or key versions.
9. Disconnect the channel. Confirm local connection metadata disappears.
10. Reconnect and confirm a new authorization session works.
11. In a separate attempt, deny Google consent. Confirm the callback consumes
    state without exchanging a code or creating a credential, then return to
    the app and confirm the disconnected state remains usable.
12. After a successful browser launch that returns without a connected channel,
    confirm the app shows the neutral retry guidance only after a successful
    connection-status response. It must not claim that consent was denied.
13. Simulate a connection-status network/server failure after app resume.
    Confirm the app shows the fetch failure rather than the neutral no-channel
    guidance, and that a later retry can still discover a connected channel.

Acceptance checklist:

- [ ] OWNER can start OAuth; USER and unauthenticated callers cannot.
- [ ] ADMIN behavior matches the intended product policy.
- [ ] State expires after its ten-minute lifetime.
- [ ] Callback state is consumed once; replay is rejected.
- [ ] Callback recovers the owner from the stored session, not browser input.
- [ ] PKCE verifier is never returned to the client and is encrypted at rest.
- [ ] Google authorization-code exchange succeeds with the configured redirect URI.
- [ ] Exactly one authorized YouTube channel is resolved.
- [ ] Refresh token is encrypted at rest and never returned by an API.
- [ ] Connection status is owner-scoped and exposes only allowlisted metadata.
- [ ] Disconnect is owner-scoped and locally tombstones encrypted credential data.
- [ ] Remote revocation outcome is recorded without exposing provider secrets.
- [ ] OAuth start, callback and connection responses have appropriate no-store
      headers where required.
- [ ] Flutter app resume refreshes once after a successful browser round-trip.
- [ ] No token, authorization code, state, verifier, key material or secret is
      present in app UI, logs, analytics, or test evidence.

## Negative and recovery tests

- [ ] Invalid, expired, missing and replayed state are rejected.
- [ ] Missing/invalid code and Google token endpoint errors return safe errors.
- [ ] User denies consent; the one-time state is consumed, no code exchange
      or credential insert occurs, the app remains usable and can retry.
- [ ] Browser returns without a connected channel; the app shows neutral retry
      guidance only after a successful authoritative status fetch and does not
      assert that the user denied consent.
- [ ] A status-fetch failure after browser return keeps its network/server
      error distinct from the neutral no-channel guidance; a later retry works.
- [ ] Browser launch fails; the resume-refresh gate is cancelled.
- [ ] OAuth start request fails; repeated taps do not create duplicate requests.
- [ ] A non-owner cannot start or disconnect another user's connection.
- [ ] A credential ID belonging to another owner is not disclosed.
- [ ] Google returns zero or multiple channel identities; no credential is stored.
- [ ] Google does not issue a refresh token; no incomplete connection is stored.
- [ ] Missing keyring configuration fails closed.
- [ ] Unknown key version/decryption failure does not disclose key details.
- [ ] Provider revocation outage does not prevent local credential tombstoning.
- [ ] A new connection can be created after disconnect.

## Evidence and exit criteria

Attach only sanitized evidence to the staging acceptance record:

- Worker deployment identifier and staging hostname (no secrets).
- D1 migration status and database identity (no row dumps containing credentials).
- Google OAuth client label/project identity (never client secret).
- CI run links and pass/fail results.
- Test case outcomes and sanitized HTTP status/response shapes.
- Flutter device/app build and observed connection/disconnection behavior.

Phase 1 is complete only when every required real-account and negative test
passes on staging, the D1 migration is verified, and the staging owner signs
off. CI synthetic tests alone do not satisfy this gate.

## Current status

- [x] OAuth state, PKCE, callback, credential storage, refresh/disconnect
      orchestration and synthetic CI coverage are implemented in the prototype.
- [x] Flutter OAuth connection lifecycle and synthetic UI tests are implemented.
- [ ] Staging resources and secrets are configured and independently verified.
- [ ] Real staging Google account authorization and channel verification pass.
- [ ] Staging refresh, disconnect, replay and recovery tests pass.
- [ ] Staging acceptance sign-off is recorded.


## Durable Object refresh-recovery staging prerequisite

The refresh-token recovery journal is a separate Durable Object persistence
boundary; it is not stored in D1. The checked-in prototype configuration
currently declares the exact binding and SQLite-class migration:

| Wrangler setting | Required value |
| --- | --- |
| Durable Object binding | `YOUTUBE_OAUTH_RECOVERY_JOURNAL` |
| Exported class | `YoutubeOAuthRefreshRecoveryJournal` |
| SQLite-class migration tag | `v1-youtube-oauth-refresh-recovery-journal` |
| Migration declaration | `new_sqlite_classes: ["YoutubeOAuthRefreshRecoveryJournal"]` |

These identifiers are implementation contracts, not evidence that a remote
staging namespace has been created. The current `wrangler.jsonc` uses a
placeholder D1 ID and a prototype Worker name. Do not deploy it to staging.
The staging owner must approve a separate staging configuration with the
staging Worker name, staging D1 database ID, this exact Durable Object binding,
and this class migration declaration. Do not rename the binding or class
without a reviewed code/config migration.

### Scheduled-trigger isolation

The prototype Wrangler config currently declares a once-per-minute cron trigger.
The Worker scheduled handler processes the D1 notification outbox only when
`FIREBASE_SERVICE_ACCOUNT_JSON` is configured; otherwise it returns without
sending or mutating outbox rows. For OAuth-only staging acceptance:

- [ ] Review the staging cron trigger explicitly. Disable it in the staging
      config unless scheduled notification delivery is part of the approved
      test scope.
- [ ] Do not configure `FIREBASE_SERVICE_ACCOUNT_JSON` for OAuth-only tests.
      If notification delivery is later approved, use a staging Firebase
      service account with least privilege and separately test the outbox.
- [ ] Confirm no production Firebase project or service-account credential is
      attached to the staging Worker.

### Staging preparation and verification

- [ ] Obtain explicit approval for staging Worker deployment and remote
      Durable Object creation/migration.
- [ ] Create/review a staging-only Wrangler config; verify its D1 database ID
      and Worker name against the restricted change record.
- [ ] Confirm the config declares
      `YOUTUBE_OAUTH_RECOVERY_JOURNAL` bound to
      `YoutubeOAuthRefreshRecoveryJournal`.
- [ ] Confirm the migration tag
      `v1-youtube-oauth-refresh-recovery-journal` is present exactly once.
- [ ] Confirm the Worker entrypoint exports
      `YoutubeOAuthRefreshRecoveryJournal`.
- [ ] Confirm D1 migrations through `0035` are applied to the staging D1
      database before testing recovery routes.
- [ ] After separate approval, apply D1 migrations using the staging config
      and inspect the remote migration list. Example command (not executed):
      `npx wrangler d1 migrations apply <STAGING_D1_DATABASE_NAME> --remote --config <STAGING_WRANGLER_CONFIG>`.
- [ ] After separate approval, deploy the staging Worker using the staging
      config so Cloudflare applies the declared Durable Object class
      migration. Example command (not executed):
      `npx wrangler deploy --config <STAGING_WRANGLER_CONFIG>`.
- [ ] Verify the deployment output identifies the intended staging Worker and
      reports the Durable Object migration; independently inspect the
      Cloudflare dashboard/API for the binding and SQLite-class migration.
- [ ] Verify the deployed Worker binding resolves at runtime using a
      non-production synthetic probe; do not expose journal operations as a
      public unauthenticated route.
- [ ] Record only sanitized Worker/deployment identifiers, D1 migration
      status, binding name, class name and migration tag in the staging
      acceptance record.

### Refresh recovery acceptance cases

Run these only after the staging owner authorizes the deployment and provides
a dedicated staging OWNER and YouTube test account. Use fault injection or
synthetic provider responses where possible; never force a real provider token
rotation merely to simulate a failure.

- [ ] D1 becomes unavailable after the journal durably accepts a rotated,
      encrypted refresh-token envelope; a later invocation reconciles D1
      without a second Google refresh call.
- [ ] Durable Object journal is unavailable before its first successful write;
      the refresh fails closed, returns no access token and retains the
      operation lock. The user is guided to controlled reauthorization rather
      than an automatic retry of the uncertain Google refresh token.
- [ ] A pending journal blocks another refresh and key rotation until recovery
      resolves it.
- [ ] A present pending journal prevents orphaned-lock revocation; recovery
      must reconcile that journal rather than revoke the credential.
- [ ] With an orphaned REFRESH lock and no journal, the authenticated owner
      recovery action requires explicit confirmation, locally tombstones the
      credential, records `REFRESH_ORPHANED_LOCK_REVOKED`, and releases the
      lock only after the D1 tombstone is confirmed.
- [ ] Repeat the orphaned-lock recovery after a simulated Worker restart and
      after a lost Durable Object release response; both retries are
      idempotent and never call Google.
- [ ] A different owner cannot inspect or recover the credential; the API
      returns the non-disclosing not-found response.
- [ ] Confirm successful local revocation requires a fresh OAuth connection
      and does not claim that Google-side token revocation occurred.

### Rollback and stop conditions

- Do not remove or roll back the Durable Object class migration while any
  staging credential, unresolved journal record, or operation lock may depend
  on it. A Worker code rollback must retain a compatible binding and class.
- Do not delete unresolved or expired journal records to make a test pass.
  Preserve the encrypted record and audit trail for controlled recovery.
- If the binding is missing, a journal read/write fails, an owner/credential
  identity check fails, or D1/journal state is ambiguous, stop refresh testing.
  Do not retry the provider refresh or return an access token.
- If a staging migration or deployment is partially applied, stop and capture
  sanitized deployment/migration identifiers. Reconcile the remote state with
  the staging owner before retrying; do not guess at rollback commands.
- Production resources, production OAuth credentials, DNS and live users are
  outside this runbook's authorization boundary.


## YouTube publication and R2 retention acceptance

The publication pipeline currently uploads a registered **generated reel** from
private R2, records the YouTube video ID, and then queries the official
YouTube Data API status endpoint. Publication metadata is accepted only when
YouTube reports all of the following:

- `uploadStatus = processed`;
- `processingDetails.processingStatus = succeeded`;
- `privacyStatus` exactly matches the configured expected visibility
  (currently public by default, or unlisted when explicitly configured);
- no upload failure or rejection reason is present; and
- the D1 publication/attempt compare-and-set succeeds.

A timeout, incomplete processing state, visibility mismatch, missing provider
status, or failed D1 write is **not** publication confirmation. Keep the
generated reel in R2 and retain the attempt for reconciliation; do not start a
second upload merely because the first response was ambiguous.

Retention rules:

- [ ] Keep the generated reel in private R2 after successful YouTube
      publication. The generated reel is the retained source artifact for the
      published social video.
- [ ] Keep original owner-uploaded property video separate from the generated
      reel. Do not treat generated-reel publication as permission to delete
      the original upload.
- [ ] Before any future original-upload deletion, require the generated reel's
      YouTube processing and expected visibility to be confirmed by the
      server-side status client, and require publication ID, URL, and
      publication timestamp to be durably committed in D1.
- [ ] A future deletion workflow must use a durable D1 deletion intent/state,
      an idempotent private-R2 delete operation, and retry/reconciliation for
      partial failures. Mark the original asset deleted only after R2 confirms
      deletion (or a verified already-absent result); never mark it deleted
      before the object-store outcome is known.
- [ ] Recheck owner/property/asset identity and publication linkage in the
      deletion transition. The deletion worker must not accept arbitrary R2
      object keys from a client and must not expose object keys or permanent
      public URLs.
- [ ] Preserve the generated reel in R2; the original-upload cleanup workflow
      must be incapable of deleting the generated-reel object.
- [ ] Test YouTube still-processing, failed/rejected upload, privacy mismatch,
      status API outage, D1 commit failure, R2 delete outage, duplicate delete,
      Worker restart between intent and object deletion, and restart after
      object deletion but before D1 completion.

**Current implementation boundary:** the Worker publication path confirms
YouTube processing/visibility and persists generated-reel publication
metadata, but it exposes no R2 deletion capability. The separate original
video publication metadata store is compare-and-set only. No original-upload
cleanup or generated-reel deletion workflow is implemented. Therefore original
video deletion remains blocked pending a separately reviewed, tested durable
deletion saga; generated reels remain retained. These checklist items are
acceptance requirements, not evidence that deletion is implemented.


## R2 upload-intent and orphaned-object acceptance

The current upload contract uses five-minute presigned PUT URLs and a D1 upload
intent. Finalization performs an R2 HEAD check and registers an object only
when it exists, is non-empty, is within the media size limit, and has the
content type recorded in the intent. Generated-reel finalization additionally
requires active owner consent and an administrator/trusted renderer caller.
Original-video and generated-reel object prefixes remain separate.

**Implemented but not enabled:** migration 0036 adds a durable orphan-cleanup
job table; the D1 repository atomically expires eligible pending IMAGE intents
and enqueues jobs. Migration 0037 preserves pending IMAGE intents as delayed
cleanup jobs when a property deletion cascades. Claims use leases with
retry/backoff and exact lease-expiry fencing. The executor rechecks the exact
job/intent identity and registered references immediately before calling its
injected bucket delete method; R2 deletion failures are durably retried. The
executor is not connected to a WorkerEnv R2 binding, route, or scheduled
handler. Its local D1 integration tests use a mocked bucket only; they do not
contact Cloudflare R2.

**Original-video safety boundary:** automatic orphan cleanup is deliberately
IMAGE-only. Expiry enqueue, the property-cascade trigger, and the executor all
exclude ORIGINAL_VIDEO jobs. Original uploaded videos may carry YouTube
publication metadata, and property cascades can remove asset rows; they must
not be swept by this generic orphan cleanup. A separate publication-aware
retention workflow is required. Generated reels are also excluded.

**Remaining gap:** no object is automatically deleted because the executor is
not wired to a real R2 binding or scheduled worker. The crash-boundary test
for R2 delete success followed by D1 completion failure is being added and
must pass Worker Runtime CI before this saga is considered validated. The
presigned PUT still lacks storage-side size enforcement; finalization size
checks protect registration but do not prevent oversized objects temporarily
occupying R2.

Before enabling cleanup, verify the deployed R2 lifecycle and D1 intent
schema. The cleanup design must satisfy all of the following:

- [ ] Persist an explicit cleanup state/intent in D1 before attempting R2
      deletion; never infer cleanup eligibility from a missing/expired client
      request alone.
- [ ] Only select intents past expiry plus a conservative grace period, still
      pending, with no registered media row and no active upload/finalization
      lease.
- [ ] Re-read and compare the exact property, owner, media kind, canonical
      object key, intent ID, and current state in the same guarded transition.
- [ ] Restrict object keys to the server-generated prefix for that intent.
      Never accept an object key supplied by a client or enumerate/delete a
      broad property prefix.
- [ ] Make R2 deletion idempotent and treat an already-absent object as
      success only after an authoritative object-store response.
- [ ] Retry transient R2 failures from durable cleanup state; recover after
      Worker restart between D1 intent claim, R2 delete, and D1 completion.
- [ ] Never delete an object referenced by a registered image, original-video,
      or generated-reel row, nor an object linked to a publication/reconciliation
      attempt.
- [ ] Keep generated reels after YouTube publication. Original-video cleanup
      remains a separate policy requiring confirmed YouTube processing,
      expected visibility, and durable publication metadata.
- [ ] Add integration tests for upload succeeds but finalize never called,
      expiry during upload, oversized and content-type-invalid objects,
      concurrent finalize versus cleanup, duplicate cleanup, R2 outage,
      Worker restart at each saga boundary, and registered-object protection.

The current presigned PUT implementation signs the Content-Type header but
does not enforce an object-size range at the storage boundary. Cloudflare's
R2 presigned-URL documentation describes PUT as a direct object upload and
does not document a presigned PUT size-range policy; do not assume an S3 HTML
POST `content-length-range` policy is available (R2 does not support S3 POST
Object).

A Worker upload proxy can count bytes while streaming to an R2 binding, but
its inbound request size is constrained by the Cloudflare zone plan: currently
100 MB on Free/Pro, 200 MB on Business, and up to 5 GB on Enterprise (subject
to the zone's configured Maximum Upload Size). Therefore a 500 MiB upload
cannot be promised through a Worker proxy on Free/Pro or Business. R2's own
object-size ceiling is not the relevant limit for this application-level
contract.

Before choosing an upload design, confirm the staging/prod zone plan and
configured Maximum Upload Size. Then either (a) use a streaming, byte-counting
Worker proxy with a verified ingress allowance above the configured maximum,
or (b) explicitly lower the product upload maximum to fit the verified ingress
limit and use a design that enforces the cap before bytes reach R2. Do not
silently rely on client-provided Content-Length, CORS, MIME type, or finalize
HEAD checks as storage-side enforcement. The 10 MiB image and 500 MiB video /
generated-reel limits remain registration checks only until this is resolved.

Finalization does enforce the size limit, which protects registration but does not prevent
an oversized object from temporarily occupying R2. Consider a storage-enforced
size constraint or a trusted upload proxy before enabling untrusted large
uploads. Until cleanup and storage-side size enforcement are implemented and
tested, do not claim automatic orphan cleanup or a hard upload-size cap.


## Property-media orphan cleanup staging boundary

The D1 orphan-cleanup foundation currently includes migrations 0036 and 0037:

- 0036 creates the durable cleanup-job table; 0037 preserves pending upload intents as delayed cleanup jobs when a property deletion cascades.
- The repository and local D1 integration suite validate expiry, reference checks, leases, retries, and deletion cascades. The Worker Runtime workflow exercises this suite only against isolated local D1 fixtures.
- This is not authorization to enable cleanup in staging. No scheduled handler currently claims these jobs or deletes R2 objects. Keep R2 deletion disabled until the storage-side deletion contract, race-safe final reference checks, retry/restart behavior, and explicit staging acceptance are complete.
- Apply migrations through 0037 only to an explicitly authorized staging D1 database. Never apply them to production as part of this acceptance runbook.


A further candidate for preserving the 500 MiB video contract without routing
the full file through a Worker request is an authenticated, server-controlled
R2 multipart flow. R2 supports multipart objects up to its documented limits,
with individual parts uploaded directly to R2; the Worker can own initiation,
part-URL issuance, authoritative part listing/validation, completion, and
abort. Before completion it must validate the actual stored part numbers,
ETags, uniform non-final part sizes, and aggregate byte count against the
500 MiB application maximum. Client-reported sizes or ETags alone are not
authoritative. The upload intent must bind the R2 upload ID, exact canonical
object key, owner, property, media kind, expiry, and allowed part plan; callers
must not be able to complete arbitrary keys or upload IDs.

This is a design candidate, not an implemented or accepted control. It needs
tests for oversized aggregate parts, missing/reordered/duplicate parts,
forged ETags, replayed completion, concurrent complete/abort, expiry,
abandoned multipart abort, Worker restart, and R2/D1 partial failure. A
lifecycle rule for incomplete multipart uploads is useful as a backstop, not
a replacement for durable application cleanup. Verify the Cloudflare R2 S3
API and current SDK behavior in the deployed Worker runtime before selecting
this approach.

#### Multipart through the Worker: per-part ingress, not one large request

Cloudflare's Workers multipart guide explicitly supports objects larger than the Worker request-body limit by sending each part in a separate Worker request; each individual part remains subject to the zone's configured request-size limit. Therefore the earlier statement that a 500 MiB object cannot pass through a Worker on Free/Pro or Business applies to a single-request proxy, not to a multipart workflow.

A viable design candidate is a Worker-mediated R2 binding flow:
- Use fixed, server-defined part sizes below the confirmed zone Maximum Upload Size (for example, 32 MiB only after confirming that setting allows it); the final part may be smaller. R2 requires non-final multipart parts to meet its 5 MiB minimum.
- The authenticated Worker creates the multipart upload against the exact canonical object key and persists the R2 upload ID, owner, property, media kind, content type, maximum total bytes, part size/count, expiry, and state in D1 before returning an upload session.
- Each part request authenticates the same owner/admin, resolves the upload ID only from the D1 session (never accepts a caller-selected key), checks session state/expiry and the server-derived expected part number/length, and streams through a FixedLengthStream of that exact length into resumeMultipartUpload(...).uploadPart(...). Reject absent/invalid length metadata; do not buffer large parts in Worker memory or trust a client-reported total file size.
- The completion endpoint accepts only a bounded part manifest. It validates unique, contiguous part numbers, expected ETags/part identities, and expected aggregate length against the server-side plan, then completes the R2 upload and HEAD-verifies the resulting object's exact size/content type before transitioning the D1 intent to COMPLETED. Completion must be idempotent/reconcilable across the R2-success/D1-failure boundary.
- Abort is owner-scoped and idempotent. Expired sessions need durable D1 cleanup state plus an abort retry worker; R2's automatic seven-day abort of incomplete uploads is only a backstop.

This architecture may preserve the 500 MiB video/reel maximum even where a single Worker request cannot carry 500 MiB. It is not implemented or enabled. Confirm the configured zone request limit and validate FixedLengthStream + R2 uploadPart behavior in the actual Wrangler compatibility/runtime version before relying on it. Test oversize/undersize streams, absent or forged length, out-of-order and duplicate parts, part replay, wrong owner, expired session, concurrent complete/abort, aggregate over-limit, Worker restart, and D1/R2 partial failure. Do not expose the R2 upload ID as sufficient authorization by itself.