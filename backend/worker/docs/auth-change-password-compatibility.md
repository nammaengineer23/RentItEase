# Authenticated change-password compatibility

## NestJS behavior

The authenticated `POST /auth/change-password` accepts `oldPassword` and
`newPassword`. Both must be non-empty strings; the new password must contain
at least eight characters. The service loads the canonical account, rejects
missing or passwordless accounts, compares the old password using bcrypt,
hashes the replacement with bcrypt cost 10, and transactionally updates the
password while deleting every refresh-token row for the account.

## Worker implementation

The Hono route requires the application JWT middleware and derives the user
ID exclusively from its canonical database-backed principal. It validates
the JSON body, loads only the caller's password hash, verifies the old
password with Worker-compatible bcryptjs, and hashes the new password at cost
10. Passwords are never returned or logged. Federated/passwordless accounts
cannot set a local password through this endpoint, matching NestJS behavior.

The final write uses one D1 batch: a conditional password-hash update followed
by a user-scoped refresh-token deletion guarded by the newly stored hash.
D1 batch atomicity ensures both statements commit or roll back together. The
conditional update includes the previously-read hash so concurrent password
changes cannot silently overwrite a newer password. If the conditional update
does not affect exactly one row, the handler returns a conflict and does not
report success.

## Tests and limits

Synthetic tests cover successful bcrypt cost-10 replacement, old-password
rejection, refresh-session revocation, wrong old password, minimum length,
unknown/caller-selected fields, missing bearer, passwordless accounts, and
avoidance of writes after validation/authentication failures. The diagnostic
probe is guarded by `PROTOTYPE_TEST_MODE` and the CI workflow checks it is
404 when that mode is disabled.

The route has not yet been validated against a production D1 database or
concurrent live traffic. The Worker prototype CI must complete before this
port is considered verified. Existing short-lived access JWTs are not
immediately revoked by refresh-token deletion, matching the current logout
and password-change behavior; immediate access-token revocation would need a
separate session-version or denylist design decision.
