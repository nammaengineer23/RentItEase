# Auth me profile fields and photo-storage compatibility

## NestJS contract

The authenticated `GET /auth/me` route returns the current user record with
`id`, `fullName`, `email`, `phone`, `photoUrl`, and `role`. The NestJS
service resolves keys under `profile-images/{userId}/` through its legacy
Firebase Storage integration. Non-storage external profile URLs (such as
Google profile images) are preserved.

## Worker implementation

The Worker now resolves `phone` and `photoUrl` from the canonical D1 User
row and returns the same top-level profile fields. Role and contact values
come from the database, not JWT claims. The response never exposes
`passwordHash` or a private storage object key.

External HTTPS photo URLs are retained only when they contain no embedded
credentials. Non-HTTPS URLs are rejected. Legacy `profile-images/` keys
currently serialize as `photoUrl: null` in the Worker because the Worker
does not yet have a Firebase profile-photo download-URL integration.

## R2 boundary / follow-up

The existing Worker R2 presigner deliberately accepts only
`properties/` object keys. It is not valid to sign a legacy Firebase
`profile-images/` key as if it were an R2 object. Property media remains
private R2 media under the existing policy.

A separate profile-photo storage migration is required before returning
short-lived R2 photo URLs: define a profile-photo R2 key namespace and
ownership checks, migrate/upload profile objects, add short-lived signed GET
resolution after canonical authentication, and retain a safe compatibility
path for existing Firebase-backed photos. This change does not move profile
photos, alter Firebase Storage, or change upload behavior.
