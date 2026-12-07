import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type OwnerRequestAdminContext = Context<{ Variables: { applicationUser: { id: string; role: string } } }>;

export interface OwnerRequestAdminStore {
  listPending(): Promise<Array<{id:string;fullName:string;email:string;phone:string|null;ownerRequestStatus:string;ownerRequestedAt:Date|null}>>;
  findUser(id:string): Promise<{id:string;role:string;ownerRequestStatus:string}|null>;
  rejectPending(id:string, reviewedAt:Date): Promise<{id:string;role:string;ownerRequestStatus:string;ownerReviewedAt:Date|null}>;
  recordRejection(input:{adminId:string;userId:string;before:unknown;after:unknown;ipAddress:string|null;device:string|null;reason:string}): Promise<void>;
}

export function createListOwnerRequestsHandler(store:OwnerRequestAdminStore) {
  return async (context:OwnerRequestAdminContext) => context.json(await store.listPending());
}

/** Deliberately does not grant OWNER: NestJS requires an approved property before owner capability. */
export function createRejectOwnerRequestHandler(store:OwnerRequestAdminStore,clock:()=>Date=()=>new Date()) {
  return async (context:OwnerRequestAdminContext) => {
    const principal=context.get('applicationUser') as {id:string;role:string}|undefined;
    if(!principal||principal.role!=='ADMIN') throw new ApiError('forbidden','Insufficient permissions.');
    const id=context.req.param('id');
    if(!id||id.length>128) throw new ApiError('bad_request','Invalid user id.');
    const user=await store.findUser(id);
    if(!user) throw new ApiError('not_found','User not found.');
    if(user.ownerRequestStatus!=='PENDING') throw new ApiError('bad_request','No pending owner request found.');
    const updated=await store.rejectPending(id,clock());
    await store.recordRejection({
      adminId:principal.id,userId:id,before:user,after:updated,
      ipAddress:context.req.header('CF-Connecting-IP')??null,
      device:context.req.header('user-agent')??null,
      reason:'Owner access rejected',
    });
    return context.json(updated);
  };
}
