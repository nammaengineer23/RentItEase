# Firebase Cloud Messaging HTTP v1 sender (Worker prototype)

## Implemented boundary

`src/notifications/firebase-fcm-http-v1.ts` implements the FCM HTTP v1 transport without the Firebase Admin SDK:

- Reads a service-account JSON document supplied at runtime (never from source control).
- Signs a short-lived RS256 OAuth assertion using Workers Web Crypto and exchanges it for a Google OAuth access token.
- Caches the access token in the Worker isolate until shortly before expiry.
- Sends a notification and string-only data payload to the FCM HTTP v1 project endpoint.
- Returns Google's message resource name on success.
- Maps the explicit FCM `UNREGISTERED` error detail to the existing NestJS-compatible invalid-registration-token error code.

Synthetic CI uses a generated ephemeral RSA keypair and mocked Google endpoints. It checks assertion claims, token caching, request URL/payload, successful message ID, malformed service-account rejection, and unregistered-token error mapping. It does not call Google or use a real Firebase project/token.

## Required runtime binding (not configured)

The sender expects the JSON service-account document through the Worker secret binding:

- `FIREBASE_SERVICE_ACCOUNT_JSON`

The JSON must include `project_id`, `client_email`, and an unencrypted PKCS#8 `private_key`. Optional `token_uri` defaults to Google's OAuth token endpoint. Keep this secret out of `wrangler.jsonc`, repository files, CI logs, and client applications. No secret has been created or configured by this prototype.

## Not yet implemented

This module is only the provider transport. It is not mounted to an HTTP endpoint and does not yet claim or deliver `NotificationOutbox` rows. The D1 delivery processor still needs atomic event leases, per-device delivery ledger creation, preference checks, invalid-token cleanup, bounded retry/backoff, terminal state reconciliation, and a scheduled Worker trigger. Until those pieces are implemented and validated together, push delivery is **not active** on the Worker.

No production Firebase project, FCM credential, Worker secret, schedule, deployment, or push delivery was changed by this work.
