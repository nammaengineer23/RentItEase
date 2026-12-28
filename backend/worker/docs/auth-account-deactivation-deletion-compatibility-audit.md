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
- The NestJS JWT strategy performs a database lookup by JWT subject on every guarded request and rejects missing, inactive, or soft-deleted users. Already-issued access JWTs are therefore rejected on the next guarded request after the account-state change commits.
- Worker access-JWT middleware resolves the JWT subject against the canonical D1/Prisma user row on each protected request. The canonical resolver rejects missing, inactive, soft-deleted, or invalid-role users. Lookup errors fail closed with HTTP 503.
- Worker refresh-session resolution also uses the canonical account state; inactive or deleted users cannot refresh. This is not a Firebase token revocation mechanism.

### Firebase identity behavior

The inspected Firebase service exposes `verifyToken(idToken)`, which calls Firebase Admin `verifyIdToken(idToken, true)`. This checks Firebase token revocation/disabled-user state when verifying a Firebase ID token. It is used during Firebase login and phone verification. The inspected service does not expose a user disable, delete, or `revokeRefreshTokens` wrapper, and the admin deactivation/deletion paths do not invoke Firebase Auth.

Consequently, a database deactivation is not equivalent to disabling the linked Firebase identity. Firebase ID tokens may continue to be valid at Firebase until Firebase-side revocation/disablement or token expiry; the RentItEase Firebase-login exchange should still reject the account while its canonical database row is inactive.

## Compatibility gaps and required decisions

1. **Deactivation session semantics:** Decide whether deactivation must revoke all RentItEase refresh sessions. Current NestJS behavior does not do so in the deactivation transaction, although refresh is rejected while the account is inactive. This leaves stored sessions until expiry/reactivation or another revocation event.
2. **Already-issued access JWTs:** Resolved by direct JWT-strategy inspection: both NestJS and Worker re-check canonical account state on guarded requests. Keep regression tests for both stacks.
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

This audit does not add a D1 account-deactivation/deletion repository, endpoint, Firebase Admin operation, migration, or policy change. Worker account lifecycle remains unimplemented until the above semantics are agreed and retention requirements are approved. The NestJS access-guard behavior and Prisma User relation inventory have now been inspected.


## Follow-up verification: NestJS access JWTs and self-service deletion

The NestJS JWT strategy was inspected directly after the first audit. Its `validate(payload)` method performs a database lookup by `payload.sub` on every authenticated request and returns `null` when the user is missing, inactive, or has `deletedAt`. Therefore, already-issued NestJS access JWTs are rejected on the next guarded request after deactivation or soft deletion commits; they are not accepted merely because their JWT expiry has not elapsed. The earlier access-guard question is now resolved for the inspected NestJS strategy.

A remaining session-policy concern is distinct from access-token rejection: admin deactivation does not delete RentItEase refresh-token rows. Refresh attempts are denied while `isActive=false`, but if the same account is later reactivated, those still-stored refresh sessions may become usable again unless another condition invalidates them. The D1 policy must explicitly choose whether deactivation revokes sessions permanently, rather than assuming the access-JWT check also revokes refresh sessions.

The self-service `SettingsService.deleteAccount` path is a **soft-delete/anonymization**, not a hard delete:
- It anonymizes the user's name/email/phone/password, sets `isActive=false` and `deletedAt`, resets owner-request status, revokes social marketing consent, anonymizes authored messages, and deletes selected account-scoped rows and refresh sessions in one PostgreSQL transaction.
- It does not delete the User row or all related domain records. Owned Property rows remain in the database; public Worker/NestJS visibility checks must continue excluding properties whose owner is inactive or deleted.
- Before the transaction, it collects legacy property `videoPublicId` and image `publicId` values. After the DB transaction, it calls the legacy `StorageService.deleteImage` for those IDs and for a narrowly validated profile-image key. This is not yet an R2-aware object-key cleanup workflow.

**R2 migration implication:** do not port this post-transaction legacy storage deletion directly into the D1 account workflow. The D1 property media model stores private R2 object keys and the multipart recovery/orphan cleanup state machines are separate. Account deletion must first define a durable, owner-independent media cleanup queue that captures exact R2 object keys before account/property references are removed, preserves generated-reel and YouTube publication evidence, and only deletes eligible originals after the corresponding publication/retention policy is satisfied. No generic cascade or broad prefix delete is acceptable.



## Prisma User relation inventory (source schema audit)

The Prisma schema at this branch was parsed for every model with a direct `User` relation. The inventory below is a schema-level cascade map, not a legal-retention decision.

| Related model | User relation behavior | Deletion implication |
|---|---|---|
| AppFeedback | Cascade | User hard-delete removes feedback. |
| UserSettings | Cascade | Preferences are removed. |
| UserDevice | Cascade | Push-device registrations are removed; associated outbox deliveries cascade through the device. |
| NotificationOutbox | Cascade | Pending notification events are removed; delivery rows cascade through the event. |
| Property | Cascade | Owned properties and their dependent records can be removed by hard delete. |
| PropertyTermsAcceptance | Cascade | Terms evidence is removed on hard delete. |
| SocialMarketingConsent | Cascade | Owner consent rows are removed; related posts may be affected by property/consent relationships. |
| Favorite | Cascade | User favorites are removed. |
| Review | Cascade | User reviews are removed. |
| PropertyVisit | Cascade | Tenant visits and dependent booking rows can be removed. |
| Booking | Cascade | Tenant booking history can be removed. |
| Invoice | Cascade | Invoice rows are removed; this is a financial-retention blocker until policy/legal review. |
| Membership | Cascade | Membership history is removed; this is a billing/entitlement-retention blocker until policy/legal review. |
| PremiumListing | Cascade | User-associated premium listing rows are removed; property relations also cascade. |
| Lease | Cascade | Tenant lease rows are removed; this is a contractual-retention blocker until policy/legal review. |
| Notification | Cascade | User notifications are removed. |
| Conversation | Cascade | Owner/tenant conversations are removed; messages cascade with the conversation. |
| Message | Cascade | Sender-linked messages are removed by hard delete; self-service soft delete instead anonymizes message text. |
| RefreshToken | Cascade | Application refresh sessions are removed. |
| PasswordResetToken | Cascade | Password-reset tokens are removed. |
| OtpCode | Cascade | OTP records are removed. |
| PropertyEnquiry | Cascade | Sender-linked enquiries are removed; property deletion also cascades. |
| AdminAuditLog | SetNull | Audit event remains while the deleted admin reference is nulled. |

The User model also exposes relation collections for these models; the table records the corresponding relation field behavior from the owning model. Property deletion has a second-order cascade across property-linked media, amenities, visits, bookings, leases, social consent/posts, terms acceptances, and other property dependents. The Worker D1 schema additionally has original-video and generated-reel/publication records; those must be included in the D1 retention inventory independently of Prisma's legacy schema.

### Self-service soft-delete behavior versus hard delete

The inspected NestJS self-service path does not execute the User FK cascades. It anonymizes the User row and retains owned Property rows, booking/lease/membership/invoice history, and other domain records unless explicitly deleted in its transaction. It explicitly removes selected account-scoped rows (devices, refresh tokens, OTP/reset tokens, notifications, favorites, feedback, reviews, and settings), anonymizes authored messages, and revokes social marketing consent. It then attempts legacy storage deletion after commit.

Do not describe this as a complete erasure of all personal data: retained property, transaction, lease, conversation, and audit-related records need field-level anonymization and retention review. Nor should a D1 implementation replace the soft-delete with a hard cascade.

### Implementation blockers before D1 account lifecycle

1. Approve retention and anonymization rules for invoices, payments, memberships, bookings, leases, enquiries, messages/conversations, terms acceptances, and admin audit events.
2. Decide admin deactivation refresh-session revocation and reactivation semantics.
3. Define Firebase disable/revoke/delete outbox operations and their retry/compensation policy.
4. Define exact-key R2 cleanup records that are independent of User/Property foreign-key cascades. Keep original-video and generated-reel cleanup publication-aware; preserve YouTube IDs/URLs/publication timestamps and never delete based only on owner deletion.
5. Define whether original uploads are retained, quarantined, or deleted after a confirmed published reel, and the retention window for generated reels and failed/unpublished media.
6. Add serializable/conditional concurrency controls for account state, refresh rotation, and deletion workflow transitions.

No D1 account lifecycle migration, endpoint, Firebase operation, or R2 deletion was added in this audit update.
