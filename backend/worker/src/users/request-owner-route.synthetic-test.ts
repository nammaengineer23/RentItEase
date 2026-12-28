import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createRequestOwnerHandler } from './request-owner-route';

export async function runRequestOwnerSyntheticTests(): Promise<Record<string, boolean>> {
  let role = 'USER';
  let status = 'NONE';
  let writes = 0;
  const store = {
    async findUser(id: string) { return id === 'canonical-user' ? { id, role, ownerRequestStatus: status } : null; },
    async setPending(id: string, requestedAt: Date) {
      writes++; status = 'PENDING';
      return { id, role, ownerRequestStatus: status, ownerRequestedAt: requestedAt };
    },
  };
  const app = new Hono<{ Variables: { applicationUser: { id: string; role: string } } }>();
  app.onError(apiErrorHandler);
  app.patch('/users/request-owner', async (c, next) => {
    c.set('applicationUser', { id: 'canonical-user', role: 'USER' });
    await next();
  }, createRequestOwnerHandler(store, () => new Date('2026-12-07T08:00:00.000Z')));
  const first = await app.request('/users/request-owner', { method: 'PATCH' });
  const firstBody = await first.json() as { id?: string; role?: string; ownerRequestStatus?: string; ownerRequestedAt?: string };
  const pendingRequestCreated = first.status === 200 && firstBody.id === 'canonical-user' && firstBody.ownerRequestStatus === 'PENDING' && Boolean(firstBody.ownerRequestedAt);
  const duplicate = await app.request('/users/request-owner', { method: 'PATCH' });
  const duplicateRejected = duplicate.status === 400 && writes === 1;
  status = 'REJECTED';
  const retry = await app.request('/users/request-owner', { method: 'PATCH' });
  const rejectedRequestCanRetry = retry.status === 200 && writes === 2;
  role = 'OWNER'; status = 'NONE';
  const owner = await app.request('/users/request-owner', { method: 'PATCH' });
  const nonTenantRejected = owner.status === 400 && writes === 2;
  role = 'ADMIN';
  const admin = await app.request('/users/request-owner', { method: 'PATCH' });
  const adminRejected = admin.status === 400 && writes === 2;
  return { pendingRequestCreated, duplicatePendingRejected: duplicateRejected, rejectedRequestCanRetry, ownerRoleRejected: nonTenantRejected, adminRoleRejected: adminRejected };
}
