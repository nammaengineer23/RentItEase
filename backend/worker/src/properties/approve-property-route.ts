import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal={id:string;role:string};
type ApprovalContext=Context<{Variables:{applicationUser:Principal}}>;
export interface PropertyApprovalStore {
  findProperty(id:string):Promise<{id:string;ownerId:string;title:string;transactionType:string;isVerified:boolean;isAvailable:boolean;lifecycleStatus:string}|null>;
  findOwner(id:string):Promise<{id:string;role:string;ownerRequestStatus:string;isActive:boolean;deletedAt:Date|null}|null>;
  approveSubmitted(input:{propertyId:string;ownerId:string;adminId:string;reason:string|null;approvedAt:Date;before:unknown;ownerBefore:unknown}):Promise<unknown>;
}

/** Property approval is the sole transition that publishes a submitted listing and grants owner capability. */
export function createApprovePropertyHandler(store:PropertyApprovalStore,clock:()=>Date=()=>new Date()){
 return async(context:ApprovalContext)=>{
  const admin=context.get('applicationUser');
  if(!admin||admin.role!=='ADMIN')throw new ApiError('forbidden','Active admin authorization is required.');
  const id=context.req.param('id');
  if(!id||id.length>128)throw new ApiError('bad_request','A valid property ID is required.');
  const body=await context.req.json().catch(()=>null);
  if(body!==undefined&&body!==null&&(typeof body!=='object'||Array.isArray(body)||Object.keys(body as object).some(k=>k!=='reason'||typeof (body as {reason?:unknown}).reason!=='string'||((body as {reason:string}).reason.length>500))))
   throw new ApiError('bad_request','Approval body may contain only a reason of at most 500 characters.');
  const reasonValue=body&&typeof body==='object'&&!Array.isArray(body)?(body as Record<string,unknown>).reason:undefined;
  const reason=typeof reasonValue==='string'?reasonValue.trim(): '';
  const property=await store.findProperty(id);
  if(!property)throw new ApiError('not_found','Property not found.');
  if(property.isVerified||property.lifecycleStatus!=='SUBMITTED')throw new ApiError('bad_request','Only a submitted, unapproved property can be approved.');
  const owner=await store.findOwner(property.ownerId);
  if(!owner||!owner.isActive||owner.deletedAt)throw new ApiError('bad_request','The property owner account is not active.');
  const updated=await store.approveSubmitted({propertyId:id,ownerId:property.ownerId,adminId:admin.id,reason:reason||null,approvedAt:clock(),before:{isVerified:property.isVerified,isAvailable:property.isAvailable,lifecycleStatus:property.lifecycleStatus},ownerBefore:owner});
  return context.json({success:true,message:'Property approved successfully.',property:updated});
 };
}
