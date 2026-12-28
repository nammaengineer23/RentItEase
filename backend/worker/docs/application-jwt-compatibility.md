# Application access JWT compatibility

## Verified NestJS contract

The existing NestJS `AuthService.generateTokens()` issues an access JWT with:

- `sub`: RentItEase database user ID
- `email`: current database email
- HMAC algorithm: HS256 (now explicit)
- Lifetime: `JWT_ACCESS_EXPIRES_IN`, default `15m`
- Signing key: `JWT_ACCESS_SECRET`

Refresh JWTs use the separate `JWT_REFRESH_SECRET` and a seven-day lifetime. They are not valid application access tokens.

NestJS Passport validates HS256 signatures and expiry, then loads the canonical user from PostgreSQL. The Worker verifier validates the same access-token shape, then its canonical resolver loads the user from D1. Neither path authorizes from a token role claim.

## Secret requirements

The Worker verifier requires `JWT_ACCESS_SECRET` to contain at least 32 characters/bytes. NestJS configuration now enforces the same 32-character minimum. The `backend/.env.example` already describes a 32-plus-random-byte value.

For a future explicitly approved Worker staging deployment, provision the exact same access-secret value used by the corresponding NestJS staging environment through the Cloudflare Worker secret store (for example, Wrangler's secret command). Do not put secret values in `wrangler.jsonc`, source files, CI logs, or committed environment files. Never reuse `JWT_REFRESH_SECRET` as the Worker access secret.

No secret has been provisioned by this prototype work. The Worker binding is optional in the type and authentication fails closed with HTTP 503 when it is absent.

## Compatibility test

`backend/src/modules/auth/application-access-jwt.compatibility.spec.ts` uses NestJS `JwtService` to mint and verify the same HS256 access-token contract. The Worker verifier has separate Web Crypto and local-D1 middleware tests for the matching format. The NestJS compatibility suite checks that its side of the contract:

- accepts the default 15-minute access token and extracts `sub` and `email`;
- rejects a refresh token signed with a different secret;
- rejects correctly signed HS384 tokens;
- rejects expired tokens; and
- rejects secrets below the shared minimum.

This test is a compatibility check only. It does not mount Worker authentication on product routes, provision secrets, deploy a Worker, or change production resources.
