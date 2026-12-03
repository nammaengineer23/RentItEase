# Backend Worker runtime proof

This is an isolated Hono-on-Workers runtime proof. It is deliberately separate
from the existing website Worker and NestJS backend.

## Scope

- Exposes only `GET /health`.
- Uses no NestJS modules, Prisma, D1, R2, secrets, production routes, or external services.
- Does not replace or proxy the existing API.
- `workers_dev` and preview URLs are disabled; the CI check is local/dry-run only.

## Local verification

```sh
npm install
npm run check
npm run dev
```

Then request `http://localhost:8787/health`. Expected JSON:

```json
{
  "status": "ok",
  "service": "rentitease-backend-worker-prototype"
}
```

This proves only that the isolated Hono Worker entrypoint bundles and runs.
It does not prove NestJS service compatibility or D1/Prisma correctness.


## Private R2 signing primitive

The prototype includes `src/storage/r2-presigner.ts` for short-lived, S3-compatible R2 GET URL signing using the Workers Web Crypto API. The local probe uses synthetic credentials only. The presigner is not mounted as a public media endpoint and must only be called after the caller has verified property ownership or listing visibility. Do not add public bucket access or store the generated URL as the durable media identity; D1 stores the private object key.

Live R2 configuration and secrets are intentionally absent. Do not place access keys in `wrangler.jsonc` or source control; configure them as Worker secrets only after staging authorization and upload flows are implemented and approved.
