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
  Do not add an owner ID or PKCE verifier to callback parameters.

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
| `DB` | D1 binding | Staging D1 database containing migrations through 0033 |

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
6. Confirm the client is allowed to request these scopes:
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
- [ ] Confirm D1 migrations 0031, 0032, and 0033 are applied to staging.
- [ ] Confirm all five YouTube OAuth variables are configured in the staging Worker.
- [ ] Confirm the active key version exists in the keyring and all retained key
      versions needed by existing staging records remain available.
- [ ] Confirm `FIREBASE_PROJECT_ID` identifies the staging Firebase project.
- [ ] Confirm `PROTOTYPE_TEST_MODE` is not true.
- [ ] Confirm the exact callback URI matches the Google Console registration.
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
- [ ] User denies consent; the app remains usable and can retry.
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
