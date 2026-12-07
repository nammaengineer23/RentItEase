import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type VisitStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED';
type VisitRecord = { id: string; tenantId: string; status: VisitStatus; property: { ownerId: string } };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;

export interface PropertyVisitLifecycleStore {
  findVisit(id: string): Promise<VisitRecord | null>;
  transition(id: string, expected: VisitStatus, next: VisitStatus): Promise<boolean>;
  getVisit(id: string): Promise<Record<string, unknown> | null>;
}

function principal(context: RouteContext): Principal {
  const user = context.get('applicationUser');
  if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
  return user;
}
function visitId(context: RouteContext): string {
  const id = context.req.param('id');
  if (!id || id.length > 128) throw new ApiError('bad_request', 'A valid visit ID is required.');
  return id;
}
async function loadAuthorized(context: RouteContext, store: PropertyVisitLifecycleStore) {
  const user = principal(context), id = visitId(context);
  const visit = await store.findVisit(id);
  if (!visit) throw new ApiError('not_found', 'Visit not found.');
  const isAdmin = user.role === 'ADMIN';
  const isTenant = visit.tenantId === user.id;
  const isOwner = visit.property.ownerId === user.id;
  if (!isAdmin && !isTenant && !isOwner) throw new ApiError('forbidden', 'Access denied.');
  return { user, id, visit, isAdmin, isTenant, isOwner };
}
async function transition(context: RouteContext, store: PropertyVisitLifecycleStore, action: 'approve'|'reject'|'complete'|'cancel') {
  const {user,id,visit,isAdmin,isTenant,isOwner}=await loadAuthorized(context,store);
  let expected: VisitStatus, next: VisitStatus;
  if(action==='approve'||action==='reject'){
    if(!isAdmin&&!isOwner)throw new ApiError('forbidden','Only the property owner or administrator can perform this action.');
    expected='PENDING'; next=action==='approve'?'APPROVED':'REJECTED';
  } else if(action==='complete'){
    if(!isAdmin&&!isOwner)throw new ApiError('forbidden','Only the property owner or administrator can perform this action.');
    expected='APPROVED'; next='COMPLETED';
  } else {
    if(visit.status==='COMPLETED'||visit.status==='CANCELLED')throw new ApiError('bad_request',`A ${visit.status.toLowerCase()} visit cannot be cancelled.`);
    if(!isAdmin&&!isTenant&&!isOwner)throw new ApiError('forbidden','Access denied.');
    expected=visit.status; next='CANCELLED';
  }
  if(visit.status!==expected)throw new ApiError('bad_request', action==='complete'?'Only approved visits can be completed.':action==='cancel'?'Visit cannot be cancelled from its current status.':`Only pending visits can be ${action==='approve'?'approved':'rejected'}. Current status: ${visit.status}.`);
  const changed=await store.transition(id,expected,next);
  if(!changed)throw new ApiError('conflict','Visit status changed; refresh and try again.');
  const updated=await store.getVisit(id);
  if(!updated)throw new ApiError('not_found','Visit not found.');
  return context.json({success:true,message:`Visit ${action==='approve'?'approved':action==='reject'?'rejected':action==='complete'?'completed':'cancelled'} successfully.`,data:updated});
}
export const createApprovePropertyVisitHandler=(s:PropertyVisitLifecycleStore)=>(c:RouteContext)=>transition(c,s,'approve');
export const createRejectPropertyVisitHandler=(s:PropertyVisitLifecycleStore)=>(c:RouteContext)=>transition(c,s,'reject');
export const createCompletePropertyVisitHandler=(s:PropertyVisitLifecycleStore)=>(c:RouteContext)=>transition(c,s,'complete');
export const createCancelPropertyVisitHandler=(s:PropertyVisitLifecycleStore)=>(c:RouteContext)=>transition(c,s,'cancel');
