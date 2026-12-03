# Firebase account status and token revocation

## Required authentication sequence

The Worker authentication boundary performs these checks in order:

1. Verify the Firebase ID token locally: RS256 signature, Google Secure Token signing key, project issuer/audience, subject, `iat`, `auth_time`, and `exp`.
2. Query Firebase Auth `accounts:lookup` using the presented ID token and the project's Firebase Web API key.
3. Require exactly one returned account and require its `localId` to match the locally verified token subject.
4. Reject `disabled: true`.
5. Parse `validSince` as an integer Unix timestamp in seconds and reject when token `auth_time` is earlier than that timestamp. Firebase documents `validSince` as the boundary before which ID tokens are revoked.
6. Resolve the Firebase UID to the canonical D1 user and require that user to be active and not soft-deleted.
7. Perform resource-level authorization in each route handler. Authentication does not grant access to private property records or media.

The account-status lookup is deliberately not cached. A cached disabled/revocation state would create a window in which a newly disabled account or revoked session could continue to access protected routes.

## Worker configuration

- `FIREBASE_PROJECT_ID`: Firebase project ID used by local JWT verification.
- `FIREBASE_WEB_API_KEY`: Web API key for the same Firebase project, used only to call the documented Identity Toolkit `accounts:lookup` endpoint.

The Web API key is not a service-account credential. Restrict it to the Firebase Authentication / Identity Toolkit API where supported, keep it out of source control, and configure it as a Worker secret or protected environment value. Never log the key, ID token, or account lookup body.

## Failure behavior

| Condition | Middleware result |
| --- | --- |
| Missing/malformed bearer or invalid JWT | 401 |
| Firebase account disabled, revoked, or no longer found | 401 |
| Canonical D1 account missing, inactive, or soft-deleted | 401 |
| Missing Firebase project ID or Web API key | 503 |
| Firebase lookup network failure, throttling, server error, malformed response, or unexpected API error | 503 |

Failing closed with 503 on an account-status service outage avoids silently degrading to signature-only verification. A 503 is not treated as an invalid credential; clients can retry when Firebase Auth is available.

## Operational trade-off

The per-request lookup adds one Firebase Auth network round trip and consumes Identity Toolkit request quota. This is the Worker-compatible equivalent of the Firebase Admin SDK's `verifyIdToken(token, true)` revocation/disabled-account check, without importing the Node Admin SDK. Do not add a positive cache without an explicit, accepted maximum revocation-detection delay and abuse/quota analysis.

## Scope and rollout guardrail

This is an isolated prototype implementation. The Firebase middleware is not mounted on product routes, no production or staging Firebase API key has been configured, and no live Firebase account lookup has been performed. Do not deploy or expose authenticated property routes until configuration, synthetic tests, CI, and staging acceptance are complete.

## Official Firebase references

- [Firebase Auth REST API: accounts:lookup](https://firebase.google.com/docs/reference/rest/auth#section-get-account-info) — accepts an ID token and returns `localId`, `validSince`, and `disabled`.
- [Manage Firebase user sessions](https://firebase.google.com/docs/auth/admin/manage-sessions) — explains ID-token revocation and the additional server-side status lookup.
- [Verify Firebase ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) — documents the token signature and claim checks.