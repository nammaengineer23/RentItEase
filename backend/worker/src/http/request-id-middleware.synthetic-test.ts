import { Hono } from 'hono';
import { createRequestIdMiddleware } from './request-id-middleware';

export async function runRequestIdMiddlewareSyntheticTests(): Promise<Record<string, boolean>> {
  let sequence = 0;
  const app = new Hono();
  app.use('*', createRequestIdMiddleware({
    createId: () => `synthetic-request-${++sequence}`,
  }));
  app.get('/echo', (context) => context.json({
    requestId: context.get('requestId'),
  }));

  const first = await app.request('/echo', {
    headers: { 'X-Request-ID': 'attacker-controlled-value' },
  });
  const firstBody = await first.json() as { requestId?: string };
  const second = await app.request('/echo');
  const secondBody = await second.json() as { requestId?: string };

  return {
    requestIdIsGenerated: firstBody.requestId === 'synthetic-request-1',
    requestIdIsReturnedInHeader: first.headers.get('X-Request-ID') === 'synthetic-request-1',
    untrustedIncomingIdIsIgnored: firstBody.requestId !== 'attacker-controlled-value',
    requestIdsAreUniquePerRequest: secondBody.requestId === 'synthetic-request-2'
      && second.headers.get('X-Request-ID') === 'synthetic-request-2',
  };
}
