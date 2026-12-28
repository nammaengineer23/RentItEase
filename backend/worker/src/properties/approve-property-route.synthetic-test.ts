import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import {createApprovePropertyHandler} from './approve-property-route';

export async function runApprovePropertySyntheticTests():Promise<Record<string,boolean>>{
 let propertyState='SUBMITTED',verified=false,available=false,ownerRole='USER',ownerRequestStatus='PENDING',auditCount=0;
 const store={
  async findProperty(id:string){return id==='property-1'?{id,ownerId:'owner-1',title:'Test home',transactionType:'RENT',isVerified:verified,isAvailable:available,lifecycleStatus:propertyState}:null;},
  async findOwner(id:string){return id==='owner-1'?{id,role:ownerRole,ownerRequestStatus,isActive:true,deletedAt:null}:null;},
  async approveSubmitted(input:{propertyId:string;ownerId:string;adminId:string;reason:string|null;approvedAt:Date;before:unknown;ownerBefore:unknown}){
   if(propertyState!=='SUBMITTED'||verified)throw new Error('CAS failed');
   propertyState='PUBLISHED';verified=true;available=true;ownerRole='OWNER';ownerRequestStatus='APPROVED';auditCount++;
   return {id:input.propertyId,isVerified:verified,isAvailable:available,lifecycleStatus:propertyState};
  },
 };
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.patch('/admin/properties/:id/approve',async(c,next)=>{c.set('applicationUser',{id:'admin-1',role:'ADMIN'});await next();},createApprovePropertyHandler(store,()=>new Date('2026-12-07T08:00:00.000Z')));
 app.patch('/nonadmin/:id/approve',async(c,next)=>{c.set('applicationUser',{id:'user-1',role:'USER'});await next();},createApprovePropertyHandler(store));
 const response=await app.request('/admin/properties/property-1/approve',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({reason:'Reviewed'})});
 const body=await response.json() as {property?:{lifecycleStatus?:string;isVerified?:boolean;isAvailable?:boolean}};
 const approval= response.status===200&&body.property?.lifecycleStatus==='PUBLISHED'&&body.property.isVerified===true&&body.property.isAvailable===true&&ownerRole==='OWNER'&&ownerRequestStatus==='APPROVED'&&auditCount===1;
 const duplicate=await app.request('/admin/properties/property-1/approve',{method:'PATCH',headers:{'content-type':'application/json'},body:'{}'});
 const duplicateRejected=duplicate.status===400&&auditCount===1;
 const forbidden=await app.request('/nonadmin/property-2/approve',{method:'PATCH',headers:{'content-type':'application/json'},body:'{}'});
 const nonAdminRejected=forbidden.status===403;
 const missing=await app.request('/admin/properties/missing/approve',{method:'PATCH',headers:{'content-type':'application/json'},body:'{}'});
 const missingRejected=missing.status===404;
 propertyState='ARCHIVED';verified=false;available=false;
 const archived=await app.request('/admin/properties/property-1/approve',{method:'PATCH',headers:{'content-type':'application/json'},body:'{}'});
 const archivedCannotBeRepublished=archived.status===400&&propertyState==='ARCHIVED'&&!verified&&!available&&auditCount===1;
 return {submittedPropertyPublishedAndOwnerPromoted:approval,repeatApprovalRejected:duplicateRejected,nonAdminDenied:nonAdminRejected,missingPropertyRejected:missingRejected,archivedPropertyCannotBeRepublished:archivedCannotBeRepublished};
}
