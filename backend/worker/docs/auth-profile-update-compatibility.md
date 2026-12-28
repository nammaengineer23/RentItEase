# Authenticated profile update compatibility

## NestJS behavior

The authenticated `PATCH /auth/me` contract accepts optional `fullName` and
`phone`. A supplied full name is trimmed and limited to 120 characters. A
supplied phone is validated as an Indian phone number. The service rejects a
phone already owned by another account with HTTP 409 and the established
RentItEase conflict message. Email, role, and profile photo are not writable
through this DTO. The response selects only id, fullName, email, phone,
photoUrl, and role.

## Worker prototype behavior

The Worker exposes the same authenticated route. It derives the account ID
only from the canonical JWT middleware principal, validates JSON before
database access, trims fullName, and writes only fullName and phone. Prisma's
unique constraint is the final concurrency-safe phone uniqueness guard;
unique violations map to HTTP 409. Missing records map to 404. The response
uses the same safe profile-photo URL resolver as `GET /auth/me`, so private
Firebase object keys are not disclosed.

The Worker currently accepts phone numbers in explicit Indian E.164 mobile
format (`+91` followed by ten digits beginning 6–9). This is intentionally
strict and may be narrower than every formatting variation accepted by
class-validator's `IsPhoneNumber('IN')`; clients should submit canonical E.164.

## Tests and safety

Synthetic tests cover authenticated update, full-name trimming, phone update,
canonical email/role preservation, private photo-key suppression, invalid
phone, blank name, unknown fields/role tampering, malformed JSON, and
duplicate-phone conflict mapping. The `/db/auth-profile-update-route-test`
probe is behind `PROTOTYPE_TEST_MODE` and the CI workflow asserts it is 404
when the flag is disabled.

No profile email, role, password, or photo fields are writable. No production
database or Firebase records are changed by this prototype work.
