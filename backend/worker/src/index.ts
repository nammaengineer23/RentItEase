import { PrismaD1 } from '@prisma/adapter-d1';
import { PrismaClient } from './generated/prisma';
import { Hono } from 'hono';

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

// Direct D1 binding probe, independent of Prisma.
app.get('/db/health', async (context) => {
  try {
    const result = await context.env.DB
      .prepare('SELECT 1 AS ok')
      .first<{ ok: number }>();

    if (result?.ok !== 1) {
      return context.json({ status: 'unavailable' }, 503);
    }

    return context.json({ status: 'ok', database: 'reachable' });
  } catch {
    return context.json({ status: 'unavailable' }, 503);
  }
});

// Prisma D1 compatibility probe. Reads only the isolated WorkerProbe table.
app.get('/db/prisma-health', async (context) => {
  try {
    const adapter = new PrismaD1(context.env.DB as never);
    const prisma = new PrismaClient({ adapter });
    const rows = await prisma.workerProbe.count();

    return context.json({ status: 'ok', orm: 'prisma', probeRows: rows });
  } catch {
    return context.json({ status: 'unavailable', orm: 'prisma' }, 503);
  }
});

app.notFound((context) => context.json({ status: 'not_found' }, 404));

export default app;
