# RentItEase application bearer-token contract

## Existing NestJS contract (source of truth)

RentItEase does not use a Firebase ID token as the bearer credential for ordinary authenticated API routes.

1. `POST /auth/firebase-login` accepts a Firebase Google ID token. `FirebaseService.verifyToken()` calls Firebase Admin `verifyIdToken(idToken, true)`, which checks signature/claims and requests revocation/disabled-account checking.
2. `AuthService.firebaseLogin()` requires the Firebase provider to be `google.com`, a UID, an email, and `email_verified === true`; it resolves or safely links the PostgreSQL account by immutable Firebase UID, then issues a RentItEase session.
3. `generateTokens()` signs the RentItEase access token with `JWT_ACCESS_SECRET`, payload `{ sub: userId, email }`, and expiry from `JWT_ACCESS_EXPIRES_IN` (default `15m`). The refresh token uses `JWT_REFRESH_SECRET` and expires in `7d`.
4. Protected NestJS endpoints use `JwtAuthGuard` / Passport `JwtStrategy`, which validates the RentItEase JWT with `JWT_ACCESS_SECRET`, then loads the canonical PostgreSQL user by `payload.sub` and rejects missing, inactive, or soft-deleted users.
5. The NestJS access-token strategy does not re-check Firebase revocation on every API request. Logout removes refresh-token state, while already issued access tokens remain usable until expiry unless the canonical account becomes inactive/deleted. The Worker should not claim stronger per-request Firebase revocation semantics unless the session model is deliberately changed.

## Required Worker compatibility

- Normal API `Authorization: Bearer` requests must carry the RentItEase access JWT, not a Firebase ID token.
- Verify the application JWT using the same signing algorithm and `JWT_ACCESS_SECRET` contract as NestJS. The current NestJS `JwtModule` does not explicitly override the jsonwebtoken default signing algorithm; confirm the emitted algorithm in a synthetic interoperability test before implementing verification.
- Validate signature, `exp`, `iat`, `sub`, and any claim constraints that are actually present. Do not require `iss`, `aud`, `jti`, or Firebase-specific claims: the current NestJS access-token payload does not add them.
- Resolve `sub` to the canonical D1 `User.id` (not `firebaseUid`) and reject unknown, inactive, or soft-deleted users. Role must come from the canonical D1 row, never from a client-supplied claim.
- Keep resource-level authorization in each route handler.
- Preserve the configured access-token lifetime. `15m` is the current default, not a guaranteed value when `JWT_ACCESS_EXPIRES_IN` is overridden.
- Do not accept refresh JWTs as access tokens. Refresh-token rotation and revocation remain a separate endpoint/workflow.

## Firebase token boundary

Firebase ID-token signature, provider, verified-email, disabled-account, and revocation checks belong at the Firebase sign-in exchange boundary. The existing NestJS implementation already performs the Firebase Admin `checkRevoked=true` verification during that exchange. If a future Worker implements `/auth/firebase-login`, it must reproduce the exchange policy and Firebase UID-to-account linking rules separately; it must not reuse the Firebase-ID-token middleware as the normal application API bearer guard.

## Current prototype status

The Worker branch currently contains a Firebase ID-token verifier and Firebase account-status middleware with synthetic tests. Those components validate Firebase credentials only; they do not validate RentItEase access JWTs and do not implement the NestJS bearer contract above. They are not mounted on product routes. Do not mount them as the Worker API authentication guard.

Before protected Worker routes are added, implement a separate RentItEase access-JWT verifier and canonical-user resolver keyed by D1 user ID, add synthetic interoperability tests for tokens shaped like NestJS output, and verify logout/refresh/account-deactivation behavior. No secrets or live tokens belong in tests.