import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
export interface PushDevicesStore {
  register(token: string, platform: string | null, userId: string): Promise<Record<string, unknown>>;
  unregister(token: string, userId: string): Promise<void>;
}
function principal(c: RouteContext) {
  const user = c.get('applicationUser');
  if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
  return user;
}
async function body(c: RouteContext) {
  try {
    const value = await c.req.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid');
    return value as Record<string, unknown>;
  } catch { throw new ApiError('bad_request', 'A valid JSON body is required.'); }
}
export function createRegisterPushDeviceHandler(store: PushDevicesStore) {
  return async (c: RouteContext) => {
    const user = principal(c), input = await body(c);
    if (Object.keys(input).some(k => !['token', 'platform'].includes(k))) throw new ApiError('bad_request', 'Unknown request fields are not allowed.');
    if (typeof input.token !== 'string' || !input.token.trim() || input.token.length > 4096) throw new ApiError('bad_request', 'A valid device token is required.');
    if (input.platform !== undefined && input.platform !== null && (typeof input.platform !== 'string' || input.platform.length > 32)) throw new ApiError('bad_request', 'Platform must be a string of at most 32 characters.');
    const device = await store.register(input.token.trim(), input.platform as string | null | undefined ?? null, user.id);
    return c.json(device);
  };
}
export function createUnregisterPushDeviceHandler(store: PushDevicesStore) {
  return async (c: RouteContext) => {
    const user = principal(c), input = await body(c);
    if (Object.keys(input).some(k => k !== 'token')) throw new ApiError('bad_request', 'Unknown request fields are not allowed.');
    if (typeof input.token !== 'string' || !input.token.trim() || input.token.length > 4096) throw new ApiError('bad_request', 'A valid device token is required.');
    await store.unregister(input.token.trim(), user.id);
    return c.json({ message: 'Device removed successfully' });
  };
}
