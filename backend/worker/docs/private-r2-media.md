# Private property media on Cloudflare R2

## Scope

This Worker migration stores only property photos and original uploaded property videos in a private R2 bucket. The bucket must not have public access enabled and must not be attached to a public custom domain.

The current signer module provides:
- short-lived SigV4 GET URLs (five-minute default, fifteen-minute maximum);
- short-lived SigV4 PUT URLs (five-minute default, fifteen-minute maximum);
- a content-type-bound PUT signature for JPEG, PNG, WebP, MP4, MOV and M4V;
- rejection of non-HTTPS S3 endpoints, malformed bucket names, unsafe object keys and unsupported content types.

The PUT client must send the exact `Content-Type` header returned with the signed URL. A successful PUT is not yet a trusted media record. The authenticated finalize endpoint now HEADs the object through the R2 bucket binding, verifies its actual size/content metadata, and only then persists the private object key in D1.

## Required Worker configuration (not yet provisioned)

Non-secret Worker variables:
- `R2_ACCOUNT_ID`
- `R2_BUCKET_NAME`
- `R2_S3_ENDPOINT` (the HTTPS account S3 endpoint)

Worker secrets:
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`

Never put credentials in `wrangler.jsonc`, source files, CI output, or client applications. Do not configure real credentials or provision a bucket as part of this prototype change.

## Implemented upload URL issuance

The authenticated Worker route `POST /properties/:id/media/upload-url` now:
- resolves the canonical application user from the RentItEase JWT;
- allows only the property owner or ADMIN;
- accepts only `IMAGE` or `ORIGINAL_VIDEO` and matching allowlisted MIME types;
- generates a random, property-scoped object key on the server;
- persists a five-minute `PropertyMediaUploadIntent` in D1 before returning the signed PUT URL;
- returns an opaque upload ID, signed URL, required content-type header and expiry, but no standalone object-key field;
- keeps image and original-video object prefixes separate.

Migration `0025_create_property_media_upload_intents.sql` adds the intent ledger. The endpoint returns 503 until all four R2 settings are configured. It has not been enabled against a live bucket.

**Important:** this is not yet a complete media lifecycle. The signed URL's path necessarily identifies the object to the uploader, and the intent is not considered a verified media record until an authenticated finalize route performs an R2 HEAD/metadata check and persists the corresponding PropertyImage/original-video reference. Do not publish or display the object based only on the upload intent.

## Image upload finalization

The authenticated route `POST /properties/:id/media/:uploadId/finalize` is implemented for both images and original videos, with separate D1 records and size limits.

- It looks up the upload intent using both the property ID and opaque upload ID.
- It authorizes the original uploader or ADMIN.
- It rejects non-pending and expired intents.
- It performs `R2_MEDIA_BUCKET.head(objectKey)` against the private R2 bucket binding.
- It rejects missing objects, empty objects, images larger than 10 MiB, and content-type mismatches.
- It atomically changes the D1 intent to `COMPLETED` and inserts the private `PropertyImage` record through a D1 batch.
- The image record stores only the object key, verified content type and byte size; no public URL is persisted.

The Worker needs an R2 bucket binding named `R2_MEDIA_BUCKET` pointing to the same private bucket used by the S3-compatible presigned PUT credentials. Add this binding only after the private bucket is provisioned and staging configuration is explicitly approved. Without it, finalization returns 503.

Original-video intents now finalize into a separate `PropertyOriginalVideoAsset` record through the same authenticated route. The Worker performs an R2 HEAD check, enforces a 500 MiB maximum, verifies the signed content type, and atomically marks the intent completed while inserting the asset in D1. The asset stores its private object key, owner/property references, verified MIME type and byte size. It is not inserted into `PropertyImage` and is not exposed by the public image endpoint.

Migration `0026_create_original_video_assets.sql` adds this separate asset table. The schema includes nullable YouTube publication metadata fields, but this step does not publish to YouTube or create generated reels. No API currently deletes an original video. Retention/deletion must remain disabled until a future publication workflow verifies YouTube processing/visibility and commits the publication ID and URL to D1; generated reels remain separately retained in R2.

## Private owner/admin image preview

The authenticated route `GET /properties/:id/media/private` supports private draft and submitted-property image previews.

- Requires the existing application JWT and canonical user resolution.
- Allows only the property owner or an ADMIN; unrelated users are rejected before any URL is signed.
- Does not require the property to be published, verified, or available, so owners can review their own draft/submitted media.
- Returns five-minute signed GET URLs and safe image metadata, never R2 object keys.
- Returns 404 for missing properties and 503 if R2 S3 credentials are not configured.

## Private original-video preview

The authenticated route `GET /properties/:id/media/original-video/private` returns five-minute signed GET URLs for the property's original uploaded videos.

- Access is limited to the property owner or ADMIN, checked before any URL is signed.
- Only asset records in `AVAILABLE` state are returned; deleted/retired records are omitted.
- The response includes video metadata and optional YouTube publication metadata separately.
- R2 object keys are never returned, and no original video is exposed through the public image endpoint.
- Generated reels remain separate R2 objects and are not represented by this route.

## Generated reel upload and verified registration

The Worker exposes an ADMIN-only generated-reel upload flow. Owner consent is implemented through OWNER-only grant/revoke/read endpoints, and the trusted Remotion renderer is integrated through authenticated claim and callback boundaries (but is not yet provisioned or invoked):

- `POST /properties/:id/generated-reels/upload-url` accepts only an allowlisted video MIME type and generates the object key under `properties/{propertyId}/generated-reels/`.
- The upload intent is stored in `PropertyGeneratedReelUploadIntent` with a five-minute expiry. The response returns an opaque upload ID, short-lived signed PUT URL and exact `Content-Type` header; it does not return an object-key field.
- `POST /properties/:id/generated-reels/:uploadId/finalize` requires ADMIN authentication and performs an R2 HEAD through `R2_MEDIA_BUCKET`. It rejects missing, empty, oversized (>500 MiB), expired, already completed, or content-type-mismatched uploads.
- Finalization uses a D1 batch compare-and-set to complete the upload intent and insert a separate `PropertyGeneratedReel` row. No public URL is stored and no delete operation exists.
- The generated reel remains available after YouTube publication; the YouTube URL/publication ID are independent metadata.

The upload endpoints are unavailable until the S3 credentials and R2 bucket binding are configured. The upload flow is gated by an active owner consent record for the same property owner, at the current consent version `1.0`. Both upload URL issuance and finalization re-check consent; finalization also includes the consent predicate in its conditional D1 update so a revocation racing the R2 HEAD check prevents the reel record from being committed. The owner can grant/revoke consent through `POST /social-media/owner/consent` and read it through `GET /social-media/owner/consent/:propertyId`. These endpoints require the canonical application JWT and OWNER role, verify property ownership, reject unknown input fields, and do not expose prepared media URLs or private object keys. The trusted Remotion renderer is not yet provisioned or invoked, and YouTube API publishing remains pending. The consent-bound render-job queue and authenticated claim/callback protocol are implemented:
- `POST /social-media/owner/render-jobs` is OWNER-only and accepts only `propertyId`, `sourceVideoAssetId`, and an optional caller idempotency key.
- D1 inserts the job only when the source video belongs to the authenticated property's owner, is AVAILABLE, the owner account is active, and current version `1.0` marketing consent is active and unrevoked.
- Jobs begin in `PENDING`, have a maximum of three attempts, and carry a unique idempotency key. Duplicate requests return the existing job.
- No R2 key, renderer endpoint, callback secret, or generated media URL is accepted from the owner.
- The queue now has an atomic D1 claim operation. It revalidates property ownership, active owner account, AVAILABLE source-video state, and current unrevoked consent at claim time; assigns an opaque ten-minute lease; and increments the attempt counter under a conditional `UPDATE ... RETURNING`. A live lease prevents another claim. Expired leases can be reclaimed while attempts remain; expired jobs at the attempt limit become `FAILED`. Pending/retry jobs and expired processing jobs whose consent, owner, or source asset is no longer eligible are cancelled before claim.
- Internal completion/failure policy helpers are implemented. Completion accepts only a bounded video type/size and a generated-reel key under the leased property's `generated-reels` prefix; a D1 batch registers the separate `PropertyGeneratedReel` row and completes the job only when the exact lease token is still active and consent/source/owner eligibility remains valid. Stale lease tokens cannot register output. Failure codes are allowlisted; D1 atomically chooses `RETRY`, `FAILED`, or `CANCELLED` and computes exponential retry backoff (30 seconds, 60 seconds, then capped at one hour) from the authoritative attempt count. The internal store/policy functions are now used by authenticated renderer claim and callback routes. The callback authenticates the renderer, verifies the exact active lease, performs an R2 HEAD check of the Worker-derived output key (including size and MIME), and only then invokes D1 completion. The renderer is not provisioned or invoked yet; R2 credentials/binding remain unconfigured. Do not call completion with unverified output. No automatic publishing is enabled. ADMIN-only manual upload access remains intentionally restrictive.

Migration `0028_create_generated_reel_upload_intents.sql` adds the intent ledger; migration `0027_create_generated_reels.sql` now includes the canonical owner foreign key. CI runs synthetic authorization, expiry, metadata, and size checks and verifies that the diagnostic test route is disabled in normal mode.

## Generated reel asset records and private preview

Generated marketing reels now have a dedicated `PropertyGeneratedReel` Prisma model and D1 migration `0027_create_generated_reels.sql`. They are not stored as `PropertyOriginalVideoAsset` rows and are not exposed through either original-video or public-image routes.

The authenticated route `GET /properties/:id/media/generated-reels/private` returns five-minute signed GET URLs to the property owner or ADMIN only. Authorization happens before URL signing; retired reels are excluded; object keys are never returned. YouTube publication ID, URL and confirmation timestamp are returned as separate metadata so the client can render the social video separately from the private R2 reel.

This is the storage-record and private preview foundation, now supplemented by the ADMIN-only upload/finalization flow, owner-consent lifecycle, render queue, and authenticated renderer claim/callback protocol described above. The renderer has not been provisioned or invoked, and YouTube API publishing remains pending. No deletion operation is enabled. Keep reels after successful YouTube publication; do not infer an R2 object can be removed from the presence of a YouTube URL.

## Public image delivery

The public route `GET /properties/:id/media` returns short-lived signed GET URLs for verified images.

- It queries only properties that are verified, available, PUBLISHED, and owned by an active, non-deleted account.
- It respects the existing `PROPERTY_MARKETPLACE_ENABLED` gate.
- It signs each private object key for five minutes only after the visibility query succeeds.
- The response contains image IDs, signed URLs, display order, primary flag, section, and verified content type; it never returns R2 object keys.
- Missing, private, rejected, or unavailable listings return 404 and receive no signed URLs.
- If the R2 S3 credentials are not configured, the route returns 503.

This endpoint is public-catalog delivery only. Private draft preview is available separately at `GET /properties/:id/media/private`; it authorizes the parent property before signing.

## Required route contract before enabling uploads

1. Require a valid RentItEase application JWT and resolve the canonical D1 user.
2. Load the property by ID; authorize only its owner or an ADMIN.
3. Generate an unpredictable object key under `properties/{propertyId}/images/` or `properties/{propertyId}/videos/`; never accept a client-supplied object key.
4. Issue a five-minute signed PUT URL with an allowlisted content type and return the exact required request headers.
5. A separate authenticated finalize operation must verify object existence, byte size, content metadata and property scope before inserting a `PropertyImage.objectKey` or updating the original-video reference.
6. Media reads must repeat property visibility/authorization checks and return short-lived GET URLs. Public property JSON must never contain object keys, bucket URLs, permanent media URLs or signed URLs.
7. Reject arbitrary keys, traversal, cross-property prefixes, unsupported media types and oversized objects. Signed PUT URLs alone cannot enforce a reliable maximum upload size; enforce size during finalize and use an upload gateway/multipart policy if stronger pre-upload limits are required.

## YouTube publication confirmation gate

The Worker has a provider-response confirmation helper in `storage/youtube-publication-confirmation.ts` and a D1 compare-and-set writer in `storage/youtube-publication-d1-store.ts`.

Publication metadata is persisted only when YouTube reports all of the following:
- `uploadStatus=processed`
- `processingStatus=succeeded`
- The expected visibility (public by default) is confirmed
- No failure or rejection reason is present

The D1 writer only updates an AVAILABLE original-video asset with no existing YouTube publication and no original-deletion timestamp. A zero-row update is treated as a conflict. This step does not yet call the YouTube API, schedule uploads, or expose a publishing endpoint; it provides the verification/persistence boundary for that future integration.

The confirmation helper and D1 writer now have both focused synthetic coverage and an isolated local-D1 integration check. The D1 integration verifies that a processed, successfully processed, publicly visible provider result is persisted to the matching AVAILABLE original-video asset; the original object key remains recorded, `originalDeletedAt` remains null, and a second publication cannot overwrite the first. These tests use a local D1 database and a supplied provider-status fixture; they do not contact YouTube or prove a live provider response.

A server-side status client now exists in `storage/youtube-status-client.ts`. It calls the official YouTube Data API v3 `videos.list` endpoint for only `status,processingDetails`, uses a caller-supplied server-held Bearer token, validates the returned video ID, and maps provider status into the confirmation helper's input type. Synthetic tests use an injected fetcher; they do not make network calls or validate live OAuth credentials.

**Still required before production use:** secure OAuth/token acquisition and refresh, secret storage, an authenticated/admin-controlled publication workflow that obtains the video ID from a trusted upload record, retry/idempotency behavior, and integration tests against mocked OAuth/provider lifecycle behavior. The status client and confirmation helper are not currently wired to a production HTTP route. Do not expose a route that accepts arbitrary client-supplied `uploadStatus`, `processingStatus`, or `privacyStatus`.

Original-video cleanup remains intentionally absent. A future cleanup workflow must read the persisted publication ID/URL/timestamp from D1, re-check that the asset is still eligible, delete only the exact private R2 object key stored for that asset, and record deletion with a conditional D1 update. It must be idempotent and recover safely if R2 deletion succeeds but the D1 deletion marker update fails. No cleanup route or R2 delete operation should be enabled until that lifecycle is separately implemented and tested.

## Lifecycle constraints

- Original uploaded property video and generated reel are separate objects and separate references.
- Never delete the original video until YouTube publication is confirmed and the publication ID/URL has been committed to D1. The current Worker has no original-video deletion operation.
- Keep generated reels in R2 after successful YouTube publication.
- Property deletion must not blindly delete R2 objects. Use a later, audited orphan-reconciliation process with a grace period.
- No Firebase Storage or GCS media path is part of this Worker design.

## Current implementation boundary

The SigV4 signer, authenticated upload URL issuance, image and original-video finalization, private owner/admin previews, and public short-lived image delivery are implemented with synthetic tests. Actual R2 bindings/secrets and live bucket tests remain pending. YouTube API upload integration is also pending; the confirmation helper and conditional D1 metadata writer do not perform uploads. Do not claim R2 is live until real bucket bindings and live tests are configured and pass.


### Trusted renderer HMAC authentication contract

- `backend/worker/src/social-media/renderer-callback-auth.ts` provides HMAC-SHA256 request authentication used by both `POST /internal/renderer/claim` and `POST /internal/renderer/callback`.
- The signed canonical payload covers the Unix timestamp, callback nonce, HTTP method, URL pathname, and SHA-256 digest of the exact request body. Signatures are 32-byte HMAC values encoded as hexadecimal.
- Timestamp tolerance is five minutes; malformed headers, missing/short secrets, invalid signatures, and bodies larger than 1 MiB fail closed.
- Expected headers: `X-Render-Timestamp`, `X-Render-Nonce`, and `X-Render-Signature`. The shared secret name is `REMOTION_CALLBACK_SECRET`; it has not been created or configured in Cloudflare.
- Synthetic tests cover valid signatures, wrong secrets, stale timestamps, body tampering, malformed headers, missing secrets, and oversized bodies. Isolated-D1 integration tests also exercise authenticated claim, invalid-HMAC rejection, R2 metadata rejection, and lease-bound callback completion.
- Both HTTP routes authenticate before acting on request fields. The callback requires the exact active job lease, verifies the Worker-derived output with R2 HEAD, and uses D1 compare-and-set completion/failure operations. Those one-time lease transitions prevent a duplicate callback from changing a job after its lease is consumed or lost. A timestamp/nonce alone is not durable replay storage.


### Authenticated Remotion callback endpoint

The Worker now exposes `POST /internal/renderer/callback` as a service-to-service callback boundary:

- It requires `REMOTION_CALLBACK_SECRET` (minimum 32 characters), supplied only through the Cloudflare Worker secret store. Missing configuration returns 503; invalid/missing signatures return 401.
- HMAC-SHA256 covers timestamp, nonce, HTTP method, pathname, and the SHA-256 hash of the exact request body. Timestamps outside five minutes are rejected and request bodies are capped at 1 MiB.
- The route accepts only `application/json` (optional charset parameters are allowed) and a strict body containing `jobId`, `leaseToken`, `outcome`, and (for failures only) an allowlisted `errorCode`. Renderer-supplied R2 keys, URLs, byte sizes, or content types are rejected.
- The Worker looks up the exact active lease. For successful renders it derives the R2 key itself as `properties/{propertyId}/generated-reels/{jobId}-{attempt}.mp4`, then verifies object existence, size (1 byte–500 MiB), and actual `video/mp4` metadata with the private R2 binding before invoking the existing lease-bound D1 completion operation.
- Failure callbacks use the existing allowlisted failure processor, which applies retry/backoff and the three-attempt terminal limit.
- The D1 lease transition is one-time: a duplicate callback cannot complete or fail a job after its lease is consumed or expires. The callback nonce is signed and freshness-checked; it is not represented as durable replay storage.
- Synthetic route tests cover valid completion after R2 HEAD, safe failure, invalid signatures, missing objects, stale/consumed leases, and rejection of renderer-chosen object keys.

The callback endpoint is not a renderer invocation or job-dispatcher. No renderer URL, shared secret, R2 bucket, or live credentials have been configured. The renderer must be separately provisioned to poll the claim route, upload to the attempt-scoped object key returned as a signed PUT capability, and sign the callback; do not enable it until that deployment and its secret exchange are reviewed.

### Authenticated renderer job claim and source delivery

The Worker now also exposes `POST /internal/renderer/claim` for a separately provisioned trusted renderer:

- It uses the same HMAC-SHA256 timestamp/nonce/body-hash signature contract and requires the configured `REMOTION_CALLBACK_SECRET`.
- The request body must be an empty JSON object. Unsigned requests, malformed content types, and unexpected fields are rejected.
- D1 atomically claims at most one eligible job using the existing ten-minute lease and current owner/source/consent checks.
- The Worker loads the original-video object key only from the matching AVAILABLE D1 asset record. It verifies the key is under that property's `original-videos/` prefix and validates stored media type and size.
- The response includes a five-minute signed GET URL for the source video, a five-minute signed PUT capability for the attempt-scoped generated-reel output, the exact lease token/expiry, and attempt metadata. The raw output object key is not included as a response field; it is derived internally by the Worker and is represented only by the signed PUT URL. The original R2 object key is never returned.
- If source metadata is invalid or signing fails, the Worker consumes the lease through the existing safe failure/retry path instead of leaving an unusable active lease.

This is a polling boundary, not an active dispatch: no renderer URL is configured and no job is automatically sent to an external service. The R2 bucket and signing credentials remain unprovisioned. A production renderer must protect its shared secret, upload only to the returned attempt-scoped output key, and sign the callback after upload completion. The Worker continues to verify the output independently with R2 HEAD before D1 registration.


### Trusted renderer output upload authorization

The authenticated renderer claim response now includes both sides of the private media transfer:

- A five-minute signed GET URL for the original source video.
- A five-minute signed PUT URL for the attempt-scoped generated output, with the exact required `Content-Type: video/mp4` header.
- The output object key is derived internally by the Worker and is not exposed as a JSON field, including in the renderer claim response; the signed PUT URL is the renderer's upload capability. It is never returned to owner/client APIs.
- The output key is derived by the Worker from the claimed job ID and attempt. The renderer cannot select a different bucket key, MIME type, or upload expiry.
- The callback still independently performs R2 HEAD and verifies actual size and content type before the D1 lease completion.

A signed PUT URL is a short-lived bearer capability and does not impose a reliable maximum upload size. The callback rejects output above 500 MiB, but the trusted renderer must enforce that bound before upload; stronger pre-upload enforcement requires a constrained upload gateway or multipart policy. R2 credentials, renderer provisioning, and live transfer tests remain pending.


## YouTube OAuth access-token refresh boundary

The Worker now includes a server-side refresh-token exchange client in
`src/storage/youtube-oauth-token.ts`. It posts the OAuth refresh grant to
Google's `https://oauth2.googleapis.com/token` endpoint and validates the
returned Bearer access token and expiry before returning them to its caller.
Provider error bodies are deliberately discarded so credentials or provider
diagnostics cannot leak through thrown errors.

The refresh client accepts credentials only as explicit server-side inputs.
When integrated into a real workflow, the client ID, client secret, and
refresh token must be supplied from Worker secrets or a dedicated encrypted
credential store; they must never be accepted from a mobile/browser request,
written to logs, or returned in API responses. The refresh token is not
included in the result type. The access token is short-lived and should remain
inside the Worker invocation that needs to call YouTube Data API.

Synthetic coverage is wired to the prototype-only
`POST /db/youtube-oauth-token-test` diagnostic. CI asserts the diagnostic
returns 404 in normal mode and validates the successful mocked token exchange,
refresh-grant request shape, expiry/type checks, invalid credential rejection,
and safe handling of provider errors. Tests use an injected fetcher and do not
contact Google or require live credentials.

This is a client primitive, not an enabled OAuth integration. Still pending:
OAuth consent and least-privilege scope review; secure refresh-token onboarding,
storage, rotation, and revocation; admin authorization and account ownership;
access-token caching/refresh concurrency; YouTube upload and status workflow
integration; provider quota/retry handling; and end-to-end tests using a
controlled test channel. No OAuth secrets, callback URLs, publishing route,
or live YouTube account have been configured by this change.


### Owner-scoped YouTube OAuth refresh orchestration

The internal refresh service and orchestrator now combine owner-scoped D1
credential lookup, envelope decryption, Google token exchange, and conditional
persistence. The owner identifier must come from verified application auth
context. A missing or cross-owner credential is reported as not found before
the keyring is constructed or a provider call is made.

If Google returns a rotated refresh token, the Worker encrypts it under the
active key version and commits it using a compare-and-set against the previous
key version, IV, and ciphertext. If Google does not rotate the token, the
Worker updates `lastRefreshedAt` with the same envelope CAS. A short-lived
access token is returned to the internal caller only after persistence succeeds;
a CAS conflict discards it. Per-call key copies are zeroed and the keyring is
destroyed after the operation.

The prototype-only D1 integration probe
`POST /db/youtube-oauth-credential-refresh-orchestration-test` uses synthetic
users, encrypted tokens, and an injected mock refresh function. It covers
cross-owner denial without a provider call, timestamp persistence, encrypted
rotated-token persistence, and concurrent-envelope conflict handling. CI
asserts this diagnostic is 404 when prototype test mode is disabled. There is
still no public refresh route, OAuth consent/callback flow, live account
connection, production secret, or production D1 migration.

### Encrypted YouTube OAuth refresh-token envelope

A standalone credential-vault primitive now lives in `src/storage/youtube-oauth-credential-vault.ts`:

- Uses Web Crypto AES-256-GCM with a fresh 96-bit random IV for every encryption and a 128-bit authentication tag.
- Requires exactly 32 bytes of key material supplied by the caller; production callers must load this only from a Cloudflare Worker secret or an independently managed key service. The key is never embedded in D1 or source control.
- Authenticated additional data binds ciphertext to the exact YouTube account ID and explicit key version, preventing ciphertext from being moved between accounts or silently reinterpreted under another key version.
- The versioned envelope contains only the envelope version, key version, IV, and ciphertext. It does not contain the plaintext refresh token or raw key.
- Decryption rejects invalid key sizes, wrong account IDs, wrong key versions, malformed envelopes, modified ciphertext, and authentication failures with safe errors.

The prototype-only `POST /db/youtube-oauth-credential-vault-test` diagnostic exercises round-trip encryption, IV uniqueness, account/key-version binding, tamper and wrong-key rejection, and input validation. CI verifies this route is 404 outside prototype test mode. Tests use synthetic tokens and generated in-memory keys only.

This is deliberately only a cryptographic primitive: no D1 credential table, OAuth onboarding endpoint, admin authorization flow, or live secret has been added. Before persistence, define account ownership and consent, secret provisioning, active/previous key-version policy, rotation and re-encryption procedure, revocation/deletion semantics, audit events, and concurrency handling. A key-version value is authenticated metadata, not an automatic rotation mechanism; decryption during rotation must explicitly select the corresponding managed key. Do not store a refresh token in plaintext or enable publishing as part of this prototype step.


### YouTube OAuth credential key rotation primitive

- `storage/youtube-oauth-credential-rotation.ts` re-encrypts a stored refresh-token envelope from an explicitly supplied old key to a distinct new key version.
- Rotation authenticates/decrypts the original envelope with account-bound AAD, encrypts under a fresh AES-GCM IV and new key version, then decrypts the new envelope to verify it before returning it for persistence.
- Synthetic tests verify the rotated token remains usable with the new key, the old key cannot decrypt the new envelope, and reusing the same key version is rejected.
- Both key materials must be resolved by a future trusted Worker secret/key manager. The helper never persists keys or tokens and is not connected to an OAuth route or D1 table.
- This is a primitive, not a complete rotation operation: a future persistence layer must atomically replace the envelope, preserve the old envelope until commit succeeds, record the active key version, support rollback/retry, and audit operator-initiated rotation. Do not delete or disable an old key until all envelopes using it have been migrated and verified.


### D1 YouTube OAuth credential record (schema only)

Migration `0031_create_youtube_oauth_credentials.sql` and the matching Prisma model define a private credential record linked to its canonical RentItEase owner. D1 stores the YouTube channel identifier, envelope version, key version, AES-GCM IV and ciphertext; it never stores the refresh token in plaintext or stores encryption key material.

- The envelope AAD account identifier must be the immutable credential row ID, not a mutable channel title or user-provided value.
- A channel ID is unique across RentItEase owners, preventing the same external channel from being attached to multiple owners.
- ACTIVE rows require an IV and ciphertext and cannot have a revocation timestamp. REVOKED rows must have the IV and ciphertext cleared and a revocation timestamp.
- Key version remains as non-secret audit metadata after revocation; the encryption key itself remains outside D1.
- Owner deletion cascades the credential row. Owner-level access checks and OAuth channel ownership verification must still be enforced by any future route before reading or mutating a row.
- The migration is a schema change only. There is no OAuth callback, credential write/read API, token refresh route, automatic key lookup, or production D1 migration enabled.
- A future repository must use conditional SQL updates for rotation and revocation, and must never return IV/ciphertext to owner-facing APIs. Revocation must clear ciphertext atomically; external Google token revocation is a separate provider operation and must not be falsely reported as successful if it fails.


### YouTube OAuth D1 repository lifecycle

The internal `youtube-oauth-credential.d1-repository.ts` repository stores only versioned AES-GCM envelopes. It does not perform OAuth, resolve encryption keys, decrypt tokens, or expose credentials through owner-facing routes. The internal refresh service decrypts only within a single owner-scoped operation, exchanges the token server-side, and persists an optional Google-rotated refresh token as a new AES-GCM envelope before reporting success. Refresh timestamps and envelope replacement use compare-and-set predicates over the current envelope. Access tokens are returned only to the internal caller; refresh tokens and encrypted envelope fields are never returned. No refresh route is registered.

- Insert requires a valid owner, channel ID and encrypted envelope. The database's unique channel constraint prevents duplicate channel ownership.
- Active reads require both credential ID and owner ID and exclude revoked or incomplete records.
- Owner-scoped connection metadata listing selects only channel identity/title and lifecycle timestamps; it never selects IV, ciphertext, or key-version columns. The result is bounded to at most 20 active rows and omits revoked/incomplete credentials.
- Rotation is a compare-and-set update over credential ID, owner ID, current key version, IV and ciphertext. A stale worker cannot overwrite a newer envelope.
- Revocation uses the same compare-and-set predicates and atomically sets REVOKED while clearing IV and ciphertext. It preserves the key version and revocation timestamp as non-secret audit metadata.
- Refresh timestamp updates are owner- and key-version-scoped.
- Synthetic tests cover SQL predicates and conflict handling; isolated local D1 integration tests cover real inserts, owner isolation, rotation races and revocation cleanup.
- The repository is not wired to public routes or scheduled publishing. A separate disconnect orchestrator attempts Google remote token revocation and always performs local tombstoning; it reports provider confirmation/rejection/unavailability separately from local state. Local tombstoning alone must not be represented as provider-side revocation.


## YouTube OAuth encryption keyring and D1 rotation

The Worker now has an internal AES-256 keyring resolver and a compare-and-set rotation service for the encrypted `YouTubeOAuthCredential` envelope. This is a storage/cryptography primitive only; it does not connect a YouTube account, run OAuth callbacks, refresh provider tokens, or expose a route.

### Configuration contract (not provisioned)

- `YOUTUBE_OAUTH_ENCRYPTION_KEYRING`: Worker secret containing a JSON object that maps immutable key-version strings to base64-encoded, exactly 32-byte AES-256 keys. Keep no more than 16 versions in the keyring.
- `YOUTUBE_OAUTH_ACTIVE_KEY_VERSION`: non-secret Worker variable naming the version used for new encryptions and rotation targets.
- The active version must exist in the secret keyring. Existing credential rows may continue using older versions while they are being migrated.
- Never put key bytes in D1, source control, `wrangler.jsonc`, CI variables, request payloads, logs, or client applications. Do not print the secret JSON or decoded keys.
- Keep each previous key available until all active rows using that version have been rotated and verified; only then can its key be retired under an approved operational procedure.

The resolver strictly validates JSON shape, version syntax, base64 encoding and 32-byte key length. It returns copies of key bytes to callers, and callers zero the copies after use. The keyring exposes an explicit `destroy()` operation to zero its in-memory copies.

### Rotation contract

`rotateStoredYoutubeOAuthCredential` accepts a credential row that was already loaded with the owner-scoped active lookup. It resolves the stored key version and configured active version, decrypts using the credential row ID as AES-GCM additional authenticated data, re-encrypts under the active version, verifies the new envelope, and persists it through the repository's compare-and-set predicate over credential ID, owner ID, old key version, IV and ciphertext. A concurrent rotation returns a conflict instead of overwriting newer data. Per-call key byte copies are zeroed in a `finally` block.

The synthetic tests cover keyring parsing, unknown/malformed keys, successful re-encryption and verification, already-current credentials, and stale-write conflicts. CI also verifies the diagnostic route is 404 when prototype test mode is disabled. No real keyring secret is configured in this repository, and no production credential rows have been migrated.

### Owner-scoped YouTube OAuth credential rotation orchestration

`storage/youtube-oauth-credential-rotation-orchestrator.ts` now composes the D1 repository, Worker-secret keyring and compare-and-set rotation service:

- The caller must supply the credential ID and canonical owner ID from trusted server-side authentication context. The orchestrator loads the record with the repository's `(credentialId, ownerId, ACTIVE)` predicate before constructing a keyring or attempting decryption.
- Missing keyring or active-version configuration fails closed. A credential not owned by that owner is indistinguishable from a missing credential (`not_found`).
- The keyring is always destroyed in a `finally` block, including rotation failures and CAS conflicts. The lower-level rotation service also zeroes each resolved key copy.
- The orchestrator returns only a bounded outcome (`rotated`, `already_current`, `conflict`, `not_found`); it never returns the encrypted envelope, plaintext refresh token, key bytes, or provider tokens.
- An isolated local-D1 integration test seeds a synthetic encrypted credential, verifies cross-owner rotation is denied, rotates under the active key, decrypts only inside the test to verify token preservation, verifies repeat rotation is a no-op, and checks missing configuration fails closed. CI also asserts its diagnostic endpoint returns 404 when prototype test mode is disabled.

This remains internal orchestration plus a CI-only diagnostic. It is not exposed as an authenticated production API, does not perform Google token refresh or revocation, and does not provision secrets or rotate real account credentials. A production route must derive owner identity from verified auth middleware, add audit/rate-limit policy, and be reviewed separately before enablement.

### Owner-scoped YouTube OAuth credential revocation

`storage/youtube-oauth-credential-revocation-orchestrator.ts` provides the local credential disconnect primitive:

- It first loads an ACTIVE credential by both credential ID and owner ID; a different owner's record returns `not_found`.
- It performs the repository's conditional D1 update against the current key version, IV, and ciphertext, setting status to `REVOKED` and clearing IV/ciphertext atomically.
- Repeated revocation is non-disclosing (`not_found`); a concurrent update returns `conflict` rather than silently overwriting it.
- The isolated-D1 integration test verifies cross-owner denial, encrypted-material clearing, and repeat-revocation behavior. The prototype CI diagnostic is asserted to return 404 when prototype test mode is off.

This is local credential revocation only. It does not call Google's remote token-revocation endpoint, and it must not be described as revoking an already-issued Google access token. A future user-facing disconnect flow should perform remote revocation with server-held credentials under an explicit user action, then apply this local tombstone even if remote revocation fails, while recording a safe audit event.

### Google OAuth remote revocation client (provider primitive only)

`storage/youtube-oauth-remote-revocation.ts` adds a narrowly scoped client for Google's documented OAuth revocation endpoint:

- Sends the refresh token as form-encoded `token` to `https://oauth2.googleapis.com/revoke`; it never places the token in a URL or query string.
- Treats HTTP 200 as confirmed and other HTTP statuses as rejected. Provider response bodies are never read or returned.
- Network failures become a generic error without exposing the original fetch exception. Invalid or newline-containing tokens are rejected before network access.
- Synthetic CI tests inject a fake fetcher; no Google endpoint is contacted and no real token is used. The diagnostic is prototype-mode-only and CI asserts 404 in normal mode.

`storage/youtube-oauth-credential-disconnect-orchestrator.ts` now composes the owner-scoped D1 lookup, versioned keyring, AES-GCM decryption, Google revocation client, and local tombstone:

- The owner ID is an explicit trusted input; the D1 lookup binds credential ID, owner ID, and ACTIVE status before keyring creation or decryption. A different owner's credential is indistinguishable from missing and causes no provider call.
- The selected refresh token is decrypted only in the orchestration call and passed directly to the provider adapter; no token is returned. Per-call key bytes and the keyring are cleared in `finally` blocks.
- Google confirmation, rejection, and unavailability are reported separately from local status. Regardless of provider rejection or network failure, local revocation is attempted and encrypted IV/ciphertext are cleared through the existing D1 compare-and-set tombstone.
- A local CAS conflict is surfaced rather than reported as disconnected. The caller must safely reconcile/retry; do not claim local disconnection on conflict.
- Isolated-D1 tests cover cross-owner denial/no provider call, confirmed remote revocation plus local tombstone, remote rejection, remote failure, malformed keyring configuration, corrupted ciphertext/decryption failure with local tombstone, and repeat disconnect after revocation (no second provider call). The corrupted-ciphertext test also verifies no provider call occurs. CI asserts the diagnostic is 404 outside prototype mode.

This remains internal orchestration plus a CI-only diagnostic, not a user-facing API. No verified-auth route, audit log, rate limit, live keyring, or Google account is configured. A production disconnect endpoint still requires explicit user action, canonical owner identity from verified auth middleware, safe audit events, rate limiting, and review of CAS-conflict handling before enablement.


### Owner-scoped YouTube OAuth token refresh foundation

The Worker also contains an internal refresh-token exchange and owner-scoped D1 orchestration:

- The YouTube OAuth token client exchanges a server-held refresh token with Google's token endpoint. OAuth client ID, client secret, and refresh token must come from server-side secrets/storage; provider response bodies and credential values are never forwarded in errors.
- The refresh orchestrator performs the owner-scoped ACTIVE-row lookup before constructing the keyring or decrypting the refresh token. The owner ID must come from trusted server authentication context.
- If Google returns a rotated refresh token, the service encrypts it with the configured active key and persists the new envelope through a compare-and-set on owner, credential ID, old key version, IV, and ciphertext. A token rotation may use the same key version; key-version changes are not required for Google refresh-token rotation.
- If Google does not rotate the refresh token, the last-refreshed timestamp is updated using the same old-envelope compare-and-set. If persistence loses a race, the access token is discarded and the caller receives conflict.
- Access tokens are returned only after the corresponding D1 persistence step succeeds. Key copies and the keyring are cleared in finally blocks. The orchestrator does not cache access tokens or provide a public refresh endpoint.
- Synthetic tests cover provider response validation, ordinary token values, rotated and non-rotated refresh tokens, same-key refresh-token rotation, owner isolation, timestamp persistence, and stale-envelope conflict behavior. The D1 integration uses synthetic credentials and an injected provider fixture; it does not contact Google.

This is not an OAuth connect/callback implementation. No OAuth client secrets, encryption keyring, Google account, production credential, public route, or scheduled refresh job is configured. A production endpoint requires verified-auth integration, rate limiting, safe audit events, access-token lifecycle policy, and explicit review before enablement.


### YouTube OAuth lifecycle audit events

Migration `0032_create_youtube_oauth_audit_events.sql` adds a durable, owner-scoped D1 audit ledger for YouTube connection lifecycle events. The matching Prisma model uses an allowlisted event type and outcome. Events store only an opaque event ID, owner ID, optional credential ID, event type, outcome, and timestamp.

The repository deliberately has no arbitrary metadata field. It cannot accept provider response bodies, request payloads, access tokens, refresh tokens, encrypted envelopes, IVs, or key material. Owner history is selected with an explicit field list and is capped at 100 events (25 by default). Owner deletion cascades the history; credential deletion nulls the optional credential reference while retaining the owner event.

The prototype-only `POST /db/youtube-oauth-audit-test` runs synthetic tests for allowlisted event recording, identifier/timestamp validation, safe-field-only reads, bounded history, and absence of arbitrary metadata. `POST /db/youtube-oauth-audit-d1-integration-test` exercises real isolated local D1 persistence, owner isolation, safe result shape, and history limits using synthetic users. CI asserts both diagnostics return 404 outside prototype mode. The owner-scoped refresh, key-rotation, and disconnect orchestrators now write allowlisted audit events after their credential-state operation. Refresh success/conflict/provider failure, key rotation/conflict, remote disconnect confirmation/rejection/unavailability, and local revocation/conflict are recorded without token or provider data. Audit-write failure is surfaced rather than silently reported as success; because D1 credential mutation and audit insert are currently separate statements, this is not yet an atomic transaction and requires a reconciliation policy before public account-management routes. No public audit-history route is registered. No production D1 migration has been applied.


### YouTube OAuth authorization request and PKCE foundation

`storage/youtube-oauth-authorization.ts` now builds a Google authorization URL using a cryptographically random 256-bit state value and PKCE S256 challenge:

- Requests only the YouTube upload and read-only scopes needed for channel verification and publishing.
- Requests offline access and explicit consent so a refresh token can be issued by Google.
- Requires an HTTPS redirect URI and validates the client identifier before constructing the URL.
- Generates a separate 256-bit code verifier and returns it only to the trusted server-side caller; the verifier is never placed in the authorization URL.
- The caller must persist the state and verifier in a short-lived, one-time server-side session before redirecting the user, compare state on callback, consume the session exactly once, and exchange the code with the matching verifier. Do not put the verifier in browser storage, mobile responses, logs, or query strings.

Synthetic tests verify endpoint, scopes, offline consent, state binding, PKCE S256, verifier non-disclosure, HTTPS redirect enforcement, and minimum randomness. The prototype diagnostic is available only in local CI mode and is asserted to return 404 when prototype mode is disabled.

This is only an authorization-request primitive. No connect route, callback route, state-session D1 schema, token exchange by authorization code, channel ownership verification, live OAuth client, redirect registration, or production secret is configured. Do not enable account linking until the one-time state/verifier store and callback protections are implemented and reviewed.
