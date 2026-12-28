# Auth logout compatibility and concurrency contract

## NestJS behavior

The current NestJS `AuthService.logout(userId)` calls
`refreshToken.deleteMany({ where: { userId } })` and returns
`{ success: true, message: 'Logged out successfully.' }`. The user ID
comes from the authenticated request principal. Logout revokes all refresh
sessions for that account, not only the presented device.

## Worker behavior

`POST /auth/logout` requires the application access JWT middleware. The
handler takes the user ID only from the canonical D1-backed
`applicationUser` principal and calls Prisma
`refreshToken.deleteMany({ where: { userId } })`. Request body fields are
ignored. The response preserves the NestJS success contract and does not
disclose session counts.

## Refresh/logout concurrency

Refresh rotation conditionally updates the exact matched refresh row using
its ID, owner, old bcrypt hash, strict expiry, and active-account predicate.
Logout deletes all rows for the canonical user.

D1 serializes the two writes:
- If logout commits first, the old refresh row is gone and a later rotation
  CAS affects zero rows; no replacement tokens are released.
- If rotation commits first, logout's subsequent user-scoped delete removes
  the replacement row as well.
- An ambiguous database write error must not be treated as success or blindly
  retried by the caller. The client should reauthenticate if it cannot
  establish session state.

The application must not implement logout by accepting a user ID from the
body, query string, or token email/role claims.

## Scope

This compatibility port does not revoke already-issued short-lived access
JWTs. Their validity ends through normal expiry or the canonical account
eligibility check. Immediate access-token revocation would require a separate
session/version or denylist policy decision.
