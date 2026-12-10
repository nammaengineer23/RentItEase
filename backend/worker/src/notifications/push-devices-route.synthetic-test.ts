import { Hono } from 'hono';
import { ApiError, apiErrorHandler } from '../http/api-error';
import { createRegisterPushDeviceHandler, createUnregisterPushDeviceHandler } from './push-devices-route';
import { D1PushDevicesRepository } from './push-devices.d1-repository';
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
  // Exercise the Prisma/D1 repository contract independently of the route's Map store.
  const rows = new Map<string, any>();
  let nextId = 0;
  const prisma: any = {
    userDevice: {
      async findUnique({ where }: any) { return rows.get(where.token) ?? null; },
      async create({ data }: any) {
        if (rows.has(data.token)) throw Object.assign(new Error('unique token'), { code: 'P2002' });
        const row = { id: `d1-device-${++nextId}`, ...data };
        rows.set(data.token, row); return row;
      },
      async update({ where, data }: any) {
        const prior = [...rows.values()].find(row => row.id === where.id);
        if (!prior) throw new Error('missing row');
        const row = { ...prior, ...data }; rows.set(row.token, row); return row;
      },
      async deleteMany({ where }: any) {
        const row = rows.get(where.token);
        if (row?.userId === where.userId) { rows.delete(where.token); return { count: 1 }; }
        return { count: 0 };
      },
    },
  };
  const d1Repository = new D1PushDevicesRepository(prisma);
  await d1Repository.register('d1-token', 'android', a.id);
  const d1Transfer = await d1Repository.register('d1-token', 'ios', b.id);
  await d1Repository.unregister('d1-token', a.id);
  const d1WrongOwnerCannotUnregister = rows.get('d1-token')?.userId === b.id;
  await d1Repository.unregister('d1-token', b.id);
  const d1RepositoryOwnershipTransferAndScopedUnregister =
    d1Transfer.userId === b.id && d1WrongOwnerCannotUnregister && !rows.has('d1-token');

  // Simulate two concurrent first registrations: create loses a unique-token race,
  // then the repository must re-read and transfer the canonical row.
  const racedRows = new Map<string, any>();
  let findCalls = 0;
  const racingPrisma: any = {
    userDevice: {
      async findUnique({ where }: any) {
        findCalls++;
        return racedRows.get(where.token) ?? null;
      },
      async create({ data }: any) {
        racedRows.set(data.token, { id: 'raced-device', token: data.token, userId: 'concurrent-user', platform: 'android' });
        throw Object.assign(new Error('unique token race'), { code: 'P2002' });
      },
      async update({ where, data }: any) {
        const row = { ...[...racedRows.values()].find(item => item.id === where.id), ...data };
        racedRows.set(row.token, row); return row;
      },
      async deleteMany() { return { count: 0 }; },
    },
  };
  const racingRepository = new D1PushDevicesRepository(racingPrisma);
  const recoveredRace = await racingRepository.register('race-token', 'ios', b.id);
  const d1UniqueTokenRaceRecovered = recoveredRace.userId === b.id && findCalls === 2;

  const checks = {
    deviceRegisteredForCanonicalUser,
    unknownRegistrationFieldsRejected: unknown.status === 400,
    blankDeviceTokenRejected: invalid.status === 400,
    existingTokenOwnershipMatchesCanonicalUpsert: transferredToNewOwner,
    priorOwnerCannotUnregisterTransferredToken: wrongOwnerUnregister.status === 200 && remainsWithNewOwner,
    currentOwnerCanUnregisterDevice: unregister.status === 200 && !devices.has('fcm-token-1'),
    noUnexpectedHandlerErrors: handlerErrors.length === 0,\n    d1RepositoryOwnershipTransferAndScopedUnregister,\n    d1UniqueTokenRaceRecovered,
  };
  console.log(`Push device synthetic diagnostics: ${JSON.stringify({ checks, handlerErrors, statuses: { register: register.status, unknown: unknown.status, invalid: invalid.status, transfer: transfer.status, wrongOwnerUnregister: wrongOwnerUnregister.status, unregister: unregister.status } })}`);
  return checks;
}
