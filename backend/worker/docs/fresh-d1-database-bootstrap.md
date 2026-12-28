# Fresh D1 database bootstrap plan

## Goal

Provision a new, isolated staging D1 database for the Hono Worker. This is a new target database, not a reset of an existing database. Neon PostgreSQL remains the legacy source of truth until record reconciliation, migration validation, and an explicitly approved cutover are complete.

## Current repository state

- Worker configuration: `wrangler.jsonc`.
- Current Worker name: `rentitease-backend-worker-prototype`.
- The configured D1 binding is `DB`, but its current database name and UUID are local/prototype placeholders.
- The Worker config disables Workers Dev and preview URLs. It also contains a cron trigger and a Durable Object migration.
- D1 SQL migrations are in `backend/worker/migrations`.
- The Worker README describes this as an isolated prototype, not a production API replacement.
- Do not use the placeholder database UUID with a remote command. Do not overwrite or reset any existing D1 database.

## Target naming and isolation

Create a new Cloudflare D1 database named:

`rentitease-staging`

Use a distinct database UUID for this staging target. Keep the production database, if/when created, separate and unavailable to staging credentials. The staging Worker should use its own name and environment-specific bindings. Do not enable public Workers Dev or preview URLs merely to provision D1.

## Provisioning sequence

Run these commands from `backend/worker` only after the Cloudflare account is connected and the operator has confirmed the target account:

```sh
npx wrangler whoami
npx wrangler d1 create rentitease-staging
```

Record the returned database UUID in the staging-only Wrangler environment configuration. Do not commit credentials or API tokens. Keep the existing prototype/local configuration separate until the staging config is reviewed.

Before applying any migrations:

1. Review the complete ordered migration list and verify there are no duplicate table/index/trigger definitions or dependency-order errors.
2. Preserve both existing `0026_*` filenames. Wrangler 4.169.1 successfully applied both by full filename in the local validation run; do not renumber or rename historical migrations without a separate compatibility reason.
3. Apply the full migration sequence to a disposable local D1 database first.
4. Run the Worker schema parity checks, local D1 catalog inspection, foreign-key checks, and relevant Worker tests. The current full local validation passed on commit `5236ba0303ddc03c7773ce137fda93f5809e3e83`; see `fresh-d1-migration-validation.md`.
5. Confirm the final local migration ledger contains every expected migration exactly once.

Only after local validation, apply to the newly created staging database:

```sh
npx wrangler d1 migrations apply rentitease-staging --remote
npx wrangler d1 migrations list rentitease-staging --remote
```

The commands above are an execution plan, not evidence that the database has been created or migrated. Capture the account, database UUID, migration ledger, and verification output in the staging acceptance record. Never point these commands at a production database.

## Data and scheduler boundaries

- Do not copy Neon data during initial database creation.
- Do not run a dual-writer or dual-scheduler arrangement.
- Do not enable social publishing, scheduled-post processing, or media cleanup as part of bootstrap.
- Keep automatic social publishing disabled and the existing NestJS scheduler unchanged until record-level reconciliation and a separate cutover review are complete.
- Preserve provider publication IDs, consent evidence, audit history, and media references in the later migration design.
- No Neon schema changes, data deletion, provider token operations, R2/Firebase object deletion, or production mutation is authorized by this bootstrap plan.

## Acceptance gates

The fresh staging D1 database is ready for schema/data migration work only when all are true:

- [ ] Cloudflare account and target account identity confirmed.
- [ ] New `rentitease-staging` database UUID recorded; no existing database reused.
- [ ] Staging Wrangler binding points to that exact UUID.
- [x] Existing duplicate `0026_*` filenames validated by Wrangler using the full migration filenames; no renumbering required for the tested toolchain.
- [ ] Full migration sequence succeeds on disposable local D1.
- [ ] Local schema parity, catalog, foreign-key, and Worker checks pass.
- [ ] Remote staging migration ledger matches the reviewed migration set.
- [ ] No production resources or Neon records were modified.

Passing these gates does not authorize importing user/social records or switching scheduler ownership; those require separate reconciliation and acceptance.
