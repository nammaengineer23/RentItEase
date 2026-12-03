import { Hono } from 'hono';

type WorkerEnv = Record<string, never>;

const app = new Hono<{ Bindings: WorkerEnv }>();

app.get('/health', (context) => {
  return context.json({
    status: 'ok',
    service: 'rentitease-backend-worker-prototype',
  });
});

app.notFound((context) => context.json({ status: 'not_found' }, 404));

export default app;
