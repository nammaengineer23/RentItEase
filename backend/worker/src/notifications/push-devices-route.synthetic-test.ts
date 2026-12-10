import { Hono } from 'hono';
import { ApiError, apiErrorHandler } from '../http/api-error';
import { createRegisterPushDeviceHandler, createUnregisterPushDeviceHandler } from './push-devices-route';
const a = { id: 'device-user-a', role: 'USER' }, b = { id: 'device-user-b', role: 'USER' };
export async function runPushDevicesSyntheticTests(): Promise<Record<string, boolean>> {
  const devices = new Map<string, any>();
  const store: any = {
    async register(token: string, platform: string | null, userId: string) {
      const prior = devices.get(token);
      const row = { id: prior?.id || 'device-1', token, platform, userId };
      devices.set(token, row); return row;
    },
    async unregister(token: string, userId: string) {
      if (devices.get(token)?.userId === userId) devices.delete(token);
    },
  };
  const app = new Hono<{ Variables: { applicationUser: typeof a } }>();
  const handlerErrors: string[] = [];
  app.onError((error, context) => { if (!(error instanceof ApiError)) handlerErrors.push(error.message); return apiErrorHandler(error, context); });
  app.use('*', async (c, next) => { c.set('applicationUser', c.req.header('x-user') === 'b' ? b : a); await next(); });
  app.post('/register', createRegisterPushDeviceHandler(store));
  app.delete('/unregister', createUnregisterPushDeviceHandler(store));
  const register = await app.request('/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'fcm-token-1', platform: 'android' }) });
  const deviceRegisteredForCanonicalUser = register.status === 200 && devices.get('fcm-token-1')?.userId === a.id;
  const unknown = await app.request('/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'fcm-token-2', userId: 'attacker' }) });
  const invalid = await app.request('/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: ' ' }) });
  const transfer = await app.request('/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-user': 'b' }, body: JSON.stringify({ token: 'fcm-token-1', platform: 'ios' }) });
  const transferredToNewOwner = transfer.status === 200 && devices.get('fcm-token-1')?.userId === b.id && devices.get('fcm-token-1')?.platform === 'ios';
  const wrongOwnerUnregister = await app.request('/unregister', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'fcm-token-1' }) });
  const remainsWithNewOwner = devices.get('fcm-token-1')?.userId === b.id;
  const unregister = await app.request('/unregister', { method: 'DELETE', headers: { 'content-type': 'application/json', 'x-user': 'b' }, body: JSON.stringify({ token: 'fcm-token-1' }) });
  const checks = {
    deviceRegisteredForCanonicalUser,
    unknownRegistrationFieldsRejected: unknown.status === 400,
    blankDeviceTokenRejected: invalid.status === 400,
    existingTokenOwnershipMatchesCanonicalUpsert: transferredToNewOwner,
    priorOwnerCannotUnregisterTransferredToken: wrongOwnerUnregister.status === 200 && remainsWithNewOwner,
    currentOwnerCanUnregisterDevice: unregister.status === 200 && !devices.has('fcm-token-1'),
    noUnexpectedHandlerErrors: handlerErrors.length === 0,
  };
  console.log(`Push device synthetic diagnostics: ${JSON.stringify({ checks, handlerErrors, statuses: { register: register.status, unknown: unknown.status, invalid: invalid.status, transfer: transfer.status, wrongOwnerUnregister: wrongOwnerUnregister.status, unregister: unregister.status } })}`);
  return checks;
}
