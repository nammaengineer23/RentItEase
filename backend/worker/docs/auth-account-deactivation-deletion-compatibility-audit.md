# Account deactivation and deletion compatibility audit

Status: source audit only; no account, Firebase, or database mutations were performed.

## Scope and source behavior

Reviewed the current NestJS admin controller/service, auth service/controller, Firebase service, Prisma model relationships, and Worker canonical-user / refresh-session authentication path.

### Admin deactivation

The NestJS admin route is `PATCH /admin/users/:id/deactivate`. The service:

- Requires an active admin actor (including `isActive` and `deletedAt` checks).
- Prevents an admin from deactivating their own account and prevents deactivation of the last active admin.
- Updates only `User.isActive = false` inside a serializable Prisma transaction and records a `USER_DEACTIVATE` audit event in that transaction.
- Does **not** delete the user's refresh-token rows in the inspected transaction.
- Does **not** call Firebase Auth to disable the Firebase identity or revoke Firebase refresh tokens.

The matching activation path sets `isActive = true` and records an audit event. It does not perform a Firebase Auth re-enable operation.

### Admin deletion

The NestJS admin route is `DELETE /admin/users/:id`. The service:

- Requires an active admin actor and prevents self-deletion and deletion of the last active admin.
- Refuses deletion while the user owns properties, has an active rental booking, active lease, or active membership.
- Otherwise calls Prisma `user.delete` and records `USER_DELETE` in the same serializable transaction.
- The Prisma `RefreshToken.user` relation uses `onDelete: Cascade`, so a successful hard delete cascades the user's refresh-token rows at the database level.
- Does not call Firebase Auth to delete the corresponding Firebase user or revoke its Firebase refresh tokens.

The complete deletion policy must also account for every other User relation and its configured cascade/restrict behavior; the four business-record checks above are not a complete data-retention inventory.

### Authentication behavior

- NestJS password login checks `isActive`; Google/Firebase login rejects users that are inactive or soft-deleted; phone OTP lookup filters for active users.
- NestJS refresh-token rotation explicitly checks `isActive` and `deletedAt` before rotating, in the same transaction as refresh-token consumption/replacement.
- NestJS `validateUser` in the inspected auth service selects only identity/profile fields and does not itself filter `isActive` or `deletedAt`. The JWT strategy/guard boundary must be checked before claiming that already-issued NestJS access JWTs stop working immediately after deactivation.
- Worker access-JWT middleware resolves the JWT subject against the canonical D1/Prisma user row on each protected request. The canonical resolver rejects missing, inactive, soft-deleted, or invalid-role users. Lookup errors fail closed with HTTP 503.
- Worker refresh-session resolution also uses the canonical account state; inactive or deleted users cannot refresh. This is not a Firebase token revocation mechanism.

### Firebase identity behavior

The inspected Firebase service exposes `verifyToken(idToken)`, which calls Firebase Admin `verifyIdToken(idToken, true)`. This checks Firebase token revocation/disabled-user state when verifying a Firebase ID token. It is used during Firebase login and phone verification. The inspected service does not expose a user disable, delete, or `revokeRefreshTokens` wrapper, and the admin deactivation/deletion paths do not invoke Firebase Auth.

Consequently, a database deactivation is not equivalent to disabling the linked Firebase identity. Firebase ID tokens may continue to be valid at Firebase until Firebase-side revocation/disablement or token expiry; the RentItEase Firebase-login exchange should still reject the account while its canonical database row is inactive.

## Compatibility gaps and required decisions

1. **Deactivation session semantics:** Decide whether deactivation must revoke all RentItEase refresh sessions. Current NestJS behavior does not do so in the deactivation transaction, although refresh is rejected while the account is inactive. This leaves stored sessions until expiry/reactivation or another revocation event.
2. **Already-issued access JWTs:** Verify the NestJS JWT strategy's database lookup and active/deleted predicates. Worker already checks canonical state per request; parity cannot be asserted until the NestJS request guard behavior is confirmed.
3. **Firebase lifecycle:** Decide whether deactivation should disable the Firebase user and/or revoke Firebase refresh tokens, and whether reactivation should re-enable it. Define failure ordering and retry/reconciliation because Firebase Admin operations cannot participate in a PostgreSQL/D1 transaction.
4. **Deletion ordering:** Hard deletion cascades database refresh tokens but does not remove the Firebase identity. Choose a durable deletion workflow (for example, pending deletion state/outbox, idempotent Firebase operation, retry/reconciliation, and final DB deletion) rather than pretending an external Firebase call is atomic with D1.
5. **Retention and cascades:** Inventory all user-owned and user-referenced records, legal/financial retention requirements, audit-event retention, media objects, push-device tokens, and external provider identities before implementing hard deletion in D1.
6. **Concurrency:** Serialize deactivation/deletion against refresh rotation and other account mutations. Worker refresh rotation currently uses conditional session consumption, while NestJS uses a row lock and transaction. Add tests for both orderings and ensure no replacement session is issued after account deactivation/deletion commits.
7. **Admin invariants:** Preserve self-protection, last-active-admin protection, active-admin authorization, serializable/atomic audit behavior, and deletion blockers in any port.

## Required tests before a production-shaped D1 implementation

- Deactivation atomically changes account state and (if policy requires) revokes every RentItEase refresh session.
- Access requests and refresh attempts fail after deactivation; verify NestJS parity for access JWTs explicitly.
- Reactivation behavior is deliberate: old sessions either remain invalid or are intentionally restored; never infer this from `isActive` alone.
- Firebase disable/revoke/delete failures are recoverable and cannot leave the application reporting successful completion while the external identity remains unintentionally usable.
- Deletion is blocked for all defined retained business records and preserves required audit/financial records.
- Successful deletion removes refresh sessions and prevents future application authentication; Firebase identity cleanup is idempotent and reconciled.
- Race tests cover deactivation/deletion versus refresh rotation, login, and Firebase-login exchange.
- Cross-user tests prove the actor can affect only the explicitly authorized target and that self/last-admin invariants hold.

## Boundary

This audit does not add a D1 account-deactivation/deletion repository, endpoint, Firebase Admin operation, migration, or policy change. Worker account lifecycle remains unimplemented until the above semantics are agreed and the NestJS access-guard behavior and full user-relation retention inventory are verified.
