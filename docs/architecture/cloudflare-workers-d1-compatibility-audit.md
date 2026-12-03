# Cloudflare Workers + D1 compatibility audit

Date: 2026-12-03
Branch: `migration/cloudflare-workers-d1-prototype`
Base: `audit/cloudshell-security-work-20261202`

## Scope

This is a read-only compatibility assessment of the existing backend before any runtime or database migration. It does not change the PostgreSQL schema, dependencies, runtime, secrets, database, DNS, or deployment.

## Verified repository baseline

- `backend/package.json` declares `prisma` and `@prisma/client` as `^6.19.3`; `backend/package-lock.json` resolves both to exactly `6.19.3`.
- The current Prisma datasource is `provider = "postgresql"` and reads `DATABASE_URL`.
- The generator is `prisma-client-js` with native and Debian OpenSSL 3 binary targets, appropriate to the existing Cloud Run deployment but not a Workers D1 client configuration.
- The schema currently contains 40 models, 23 enums, 17 PostgreSQL `@db.Decimal` annotations, six optional/required `Json` fields, and 59 relation annotations.
- The current bootstrap is Express-based: `NestFactory.create(AppModule)`, Express middleware, `app.getHttpAdapter().getInstance()`, `app.listen()` and `0.0.0.0` binding.
- `AppModule` requires `DATABASE_URL`, imports both `DatabaseModule` and `PrismaModule`, and also imports filesystem/static-serving support through `ServeStaticModule` and `process.cwd()`.
- Two separate global modules each provide a class named `PrismaService`, each extending `PrismaClient`. One logs PostgreSQL on connect; both install `process.on('beforeExit', ...)` hooks.
- Existing backend package dependencies include several Node/server-oriented integrations (Express platform adapter, Multer, Sharp, Firebase Admin, Google APIs, Nodemailer, Razorpay, AWS S3 SDK). Their Worker compatibility must be tested individually; dependency presence alone is not proof of incompatibility.

## Prisma and D1 compatibility

- Current Prisma v6 documentation describes D1 support as Preview and uses the SQLite provider plus `@prisma/adapter-d1`.
- Current Prisma v7 documentation also uses the SQLite provider and `@prisma/adapter-d1`, with a Cloudflare Worker D1 binding supplied to the adapter.
- Prisma v7 D1 schema migration guidance uses `prisma migrate diff` to generate SQL and Wrangler D1 migrations to apply it. It is not the existing PostgreSQL `prisma migrate deploy` workflow.
- Prisma's D1 documentation warns that Prisma transactions are not supported by the D1 adapter and that implicit/explicit Prisma transactions do not provide ACID guarantees. Cloudflare's native D1 `batch()` can execute prepared statements atomically, but that does not establish that arbitrary existing Prisma `$transaction` code is safely portable.
- A Prisma major-version upgrade is therefore a separate compatibility task, not a dependency-only change. Do not upgrade the live backend's Prisma packages in place as part of the initial prototype.

Official references:
- Prisma ORM v6 D1 guide: https://www.prisma.io/docs/orm/v6/overview/databases/cloudflare-d1
- Prisma ORM v7 SQLite/D1 connector: https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sqlite
- Prisma ORM v7 D1 deployment guide: https://www.prisma.io/docs/guides/v7/deployment/cloudflare-d1
- Cloudflare D1 Worker API and batch semantics: https://developers.cloudflare.com/d1/worker-api/d1-database/

## Known schema portability work

- The 17 `@db.Decimal` annotations are PostgreSQL-native type annotations and must be reviewed/replaced for a separate SQLite/D1 schema. Monetary values require an explicit precision strategy (for example integer minor units) and API serialization compatibility tests; do not silently convert money to imprecise floating point.
- Keep PostgreSQL `schema.prisma` and its migration history intact. Create a separate D1/SQLite schema and a separate Wrangler SQL migration directory.
- Review every model's defaults, uniqueness, foreign keys, indexes, JSON fields, enum behavior, timestamp behavior, and relation delete/update semantics against SQLite/D1 before generating the D1 schema.
- Preserve the mobile/web API contract while introducing provider-specific repository boundaries. Prisma schema portability alone does not make database-specific queries or transaction semantics portable.

## Important unresolved audits

- GitHub code-search requests for `$transaction`, `Prisma.TransactionClient`, and `createMany` returned zero results but were marked `incomplete_results: true`. These results are inconclusive; they do not establish that the codebase has no transactions or bulk-write dependencies.
- A full source scan is still required for Prisma transaction calls, raw SQL, PostgreSQL-specific operators, Decimal arithmetic, JSON filters, relation loading, and assumptions about transaction rollback/atomicity.
- NestJS on Workers remains unproven for this application. The existing bootstrap cannot run unchanged because it starts an Express/Node HTTP listener and installs Express-specific middleware. A Hono Fetch entrypoint must be proven to invoke the Nest application without `app.listen()` or a Node HTTP server, while preserving guards, validation, filters, interceptors, request context, raw webhook bodies, CORS, and error behavior.
- The D1 prototype must also test worker-safe initialization and Prisma client lifecycle; do not retain `process.on('beforeExit')` lifecycle hooks in a Worker runtime.

## Decision / next implementation gate

Do not alter existing Prisma dependencies or PostgreSQL schema yet. First complete a reliable source-level transaction and database-feature inventory, then build a minimal isolated Prisma 7 + D1 Worker proof-of-concept (Hono Fetch + one Nest health route only if Nest bootstrap is viable). Use a separate D1 schema with a trivial model and prove local D1 read/write, deployment preview, and Actions. If the Nest bootstrap or required application modules cannot run safely in Workers, stop and evaluate Cloudflare Containers rather than rewriting NestJS business logic into Hono.

Existing PostgreSQL/Cloud Run remains untouched until the isolated prototype and staging acceptance gates pass.