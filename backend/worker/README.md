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
