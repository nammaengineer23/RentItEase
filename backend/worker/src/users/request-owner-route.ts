import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type OwnerRequestContext = Context<{ Variables: { applicationUser: { id: string; role: string } } }>;

export interface OwnerRequestStore {
  findUser(id: string): Promise<{ id: string; role: string; ownerRequestStatus: string } | null>;
  setPending(id: string, requestedAt: Date): Promise<{ id: string; role: string; ownerRequestStatus: string; ownerRequestedAt: Date | null }>;
}

/** Mirrors NestJS UsersService.requestOwnerRole; identity is supplied by canonical JWT middleware. */
export function createRequestOwnerHandler(store: OwnerRequestStore, clock: () => Date = () => new Date()) {
  return async (context: OwnerRequestContext) => {
    const principal = context.get('applicationUser') as { id: string; role: string } | undefined;
    if (!principal) throw new ApiError('unauthorized', 'Authentication required.');
    const user = await store.findUser(principal.id);
    if (!user) throw new ApiError('not_found', 'User not found.');
    if (user.role !== 'USER') throw new ApiError('bad_request', 'Only tenant accounts can request owner access.');
    if (user.ownerRequestStatus === 'PENDING') throw new ApiError('bad_request', 'Owner request is already pending.');
    return context.json(await store.setPending(principal.id, clock()));
  };
}
