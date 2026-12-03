# Backend Worker runtime proof

This is an isolated Hono-on-Workers runtime proof. It is deliberately separate
from the existing website Worker and NestJS backend.

## Scope

- Exposes only `GET /health`.
- Uses no NestJS modules, Prisma, D1, R2, secrets, production routes, or external services.
- Does not replace or proxy the existing API.
- `workers_dev` and preview URLs are disabled; the CI check is local/dry-run only.

## Local verification

```sh
npm install
npm run check
npm run dev
```

Then request `http://localhost:8787/health`. Expected JSON:

```json
{
  "status": "ok",
  "service": "rentitease-backend-worker-prototype"
}
```

This proves only that the isolated Hono Worker entrypoint bundles and runs.
It does not prove NestJS service compatibility or D1/Prisma correctness.


## Private R2 signing primitive

The prototype includes `src/storage/r2-presigner.ts` for short-lived, S3-compatible R2 GET URL signing using the Workers Web Crypto API. The local probe uses synthetic credentials only. The presigner is not mounted as a public media endpoint and must only be called after the caller has verified property ownership or listing visibility. Do not add public bucket access or store the generated URL as the durable media identity; D1 stores the private object key.

Live R2 configuration and secrets are intentionally absent. Do not place access keys in `wrangler.jsonc` or source control; configure them as Worker secrets only after staging authorization and upload flows are implemented and approved.

## Firebase ID token verification boundary

The Worker now contains src/auth/firebase-id-token.ts. It verifies Firebase Authentication ID tokens using Google's fixed Secure Token JWKS endpoint and Web Crypto RS256. It validates the key ID and algorithm, RSA signature, Firebase issuer and project audience, subject, expiry, issued-at and auth-time claims, and optional email claim types. It does not accept a client-selected key URL or algorithm and has no unsigned fallback. The Worker test uses a generated synthetic RSA keypair and injected JWKS response; it never contacts Firebase or uses a production token.

The verifier caches the fixed Google JWKS response per Worker isolate, deduplicates concurrent refreshes, honors the response max-age with a one-hour default and a six-hour maximum, and never uses expired keys after a failed refresh. An unknown kid causes one forced refresh; the token is rejected if the refreshed set still has no matching key. The response shape and RSA signing-key fields are validated before import. Synthetic tests cover cache reuse, successful key rotation, and rejection after an unsuccessful rotation refresh.

The verifier is not yet wired to an application route. Before use, bind the project ID from deployment-specific Worker configuration, use strict Bearer-token extraction, and map verified Firebase uid to the canonical D1 User via the firebaseUid mapping. Never trust email alone as account identity. Add a reviewed revocation/disabled-user policy and rate limits before exposing authenticated routes. A verified Firebase identity alone does not authorize access to a Property or its R2 object.


## Canonical Firebase user mapping

`src/auth/canonical-user.ts` resolves a cryptographically verified Firebase UID through the canonical D1 `User.firebaseUid` unique field. It returns only the canonical application ID, name, email, and role, and rejects unknown, inactive, soft-deleted, or malformed identities. The resolver does not look up by email, auto-create a User, or silently link an existing account based on a Firebase email claim. Account creation/linking must remain an explicit, separately reviewed onboarding flow.

The local D1 integration probe creates and removes a synthetic canonical User and verifies UID-only lookup, role retrieval, unknown UID rejection, inactive/deleted account rejection, and invalid UID handling. This is not yet an HTTP authentication middleware or a deployed identity route. The middleware composes strict Bearer extraction, configured Firebase project ID, JWKS caching/rotation behavior, and the resolver. It remains unmounted from application endpoints pending review of revocation/disabled-user policy and resource-level authorization. Property authorization remains a separate check.


## Firebase Bearer authentication middleware

`src/auth/firebase-auth-middleware.ts` provides a reusable Hono middleware factory. It accepts only a single strict `Authorization: Bearer <token>` value, requires `FIREBASE_PROJECT_ID` in Worker bindings, verifies the Firebase ID token, resolves its UID to an active canonical D1 user, and attaches the canonical user and verified Firebase identity to request context. Missing/malformed credentials and invalid tokens return 401; missing Firebase configuration or an unavailable account store returns 503.

The local middleware probe injects a synthetic verifier and resolver to test missing, malformed, wrong-scheme, invalid, and successful requests. No real token or Firebase project configuration is used. The middleware is not yet attached to product API routes; this prototype still exposes only its isolated probe routes. Do not treat middleware authentication as property authorization: each handler must independently enforce owner/admin/public listing visibility before accessing property records or issuing private R2 URLs. JWKS caching and one-time unknown-key refresh/rotation handling are implemented and covered by synthetic CI probes. The middleware remains unmounted from product routes pending revocation/disabled-user policy and resource-level authorization review.


## D1 schema coverage

The D1 Prisma schema is intentionally partial. See
[`docs/d1-schema-coverage.md`](docs/d1-schema-coverage.md) for the exact
missing model/enum inventory and required completion gates, and
[`docs/d1-field-parity-audit.md`](docs/d1-field-parity-audit.md) for the
shared-model field-name/type and enum-member comparison plus known mapping gaps.
A passing Worker prototype CI run does not imply full schema parity or migration
readiness.
