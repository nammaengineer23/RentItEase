import { Hono } from 'hono';

interface D1Result {
  ok: number;
}

interface D1Database {
  prepare(query: string): {
    first<T>(): Promise<T | null>;
  };
}

interface WorkerEnv {
  DB: D1Database;
}

const app = new Hono<{ Bindings: WorkerEnv }>();

app.get('/health', (context) => {
  return context.json({
    status: 'ok',
    service: 'rentitease-backend-worker-prototype',
  });
});

// This route deliberately performs only a read-only query. It does not create,
// migrate, seed, or otherwise mutate the database.
app.get('/db/health', async (context) => {
  try {
    const result = await context.env.DB
      .prepare('SELECT 1 AS ok')
      .first<D1Result>();

    if (result?.ok !== 1) {
      return context.json({ status: 'unavailable' }, 503);
    }

    return context.json({ status: 'ok', database: 'reachable' });
  } catch {
    // Do not expose SQL, binding, or database details to callers.
    return context.json({ status: 'unavailable' }, 503);
  }
});

app.notFound((context) => context.json({ status: 'not_found' }, 404));

export default app;
