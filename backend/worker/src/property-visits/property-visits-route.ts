import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type VisitStatus = 'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'|'COMPLETED';
type VisitView = Record<string, unknown> & { id: string; tenantId: string; propertyId: string; status: VisitStatus; property?: Record<string, unknown> };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;

export interface PropertyVisitsStore {
  findBookableProperty(id: string): Promise<{id:string;ownerId:string;transactionType:string;isVerified:boolean;isAvailable:boolean;lifecycleStatus:string}|null>;
  countTenantVisitsSince(tenantId:string,since:Date):Promise<number>;
  hasActiveSlot(propertyId:string,visitDate:Date):Promise<boolean>;
  createVisit(input:{propertyId:string;tenantId:string;visitDate:Date;notes:string|null}):Promise<VisitView>;
  listTenantVisits(tenantId:string|null):Promise<VisitView[]>;
  listOwnerVisits(ownerId:string):Promise<VisitView[]>;
  findVisitForParticipant(id:string):Promise<VisitView|null>;
  updatePendingVisit(id:string,patch:{visitDate?:Date;notes?:string|null}):Promise<VisitView|null>;
  deleteVisit(id:string):Promise<boolean>;
  notify?(input:{userId:string;title:string;message:string;pushBody?:string;type:'VISIT_REQUEST'|'VISIT_APPROVED'|'VISIT_REJECTED'|'VISIT_COMPLETED'|'VISIT_CANCELLED';data?:Record<string,string>}):Promise<void>;
}
function user(c:RouteContext):Principal {
 const value=c.get('applicationUser');
 if(!value?.id) throw new ApiError('unauthorized','Authentication required.');
 return value;
}
function authorized(v:VisitView,u:Principal) {
 const property=v.property as {ownerId?:string}|undefined;
 if(u.role!=='ADMIN'&&v.tenantId!==u.id&&property?.ownerId!==u.id) throw new ApiError('forbidden','Access denied.');
}
export function createPropertyVisitHandler(store:PropertyVisitsStore){
 return async(c:RouteContext)=>{
  const u=user(c); let body:unknown;
  try{body=await c.req.json();}catch{throw new ApiError('bad_request','A valid JSON body is required.');}
  if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('bad_request','A valid request body is required.');
  const b=body as Record<string,unknown>;
  if(Object.keys(b).some(k=>!['propertyId','visitDate','notes'].includes(k)))throw new ApiError('bad_request','Unknown request fields are not allowed.');
  if(typeof b.propertyId!=='string'||!b.propertyId.trim()||b.propertyId.length>128)throw new ApiError('bad_request','A valid propertyId is required.');
  if(typeof b.visitDate!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(b.visitDate))throw new ApiError('bad_request','A valid ISO visitDate is required.');
  const date=new Date(b.visitDate);
  if(!Number.isFinite(date.getTime()))throw new ApiError('bad_request','Invalid visit date.');
  if(date.getTime()<=Date.now())throw new ApiError('bad_request','Visit date must be in the future.');
  if(b.notes!==undefined&&b.notes!==null&&(typeof b.notes!=='string'||b.notes.length>500))throw new ApiError('bad_request','Notes must be a string of at most 500 characters.');
  const property=await store.findBookableProperty(b.propertyId.trim());
  if(!property)throw new ApiError('not_found','Property not found.');
  if(!property.isVerified||!property.isAvailable||property.lifecycleStatus!=='PUBLISHED')throw new ApiError('bad_request','This property is not available for visits.');
  if(property.transactionType!=='RENT')throw new ApiError('bad_request','Property visits are available only for rental listings.');
  if(property.ownerId===u.id)throw new ApiError('bad_request','You cannot book a visit for your own property.');
  if(await store.countTenantVisitsSince(u.id,new Date(Date.now()-60*60*1000))>=50)throw new ApiError('bad_request','Hourly property visit request limit reached. Please try again later.');
  if(await store.hasActiveSlot(property.id,date))throw new ApiError('conflict','This time slot is already booked.');
  let visit:VisitView;
  try{visit=await store.createVisit({propertyId:property.id,tenantId:u.id,visitDate:date,notes:(b.notes as string|null|undefined)??null});}
  catch(e){if((e as {code?:string})?.code==='P2002')throw new ApiError('conflict','This time slot is already booked.');throw e;}
  const propertyView=visit.property as {id?:string;title?:string;owner?:{id?:string}}|undefined;
  const tenantView=visit.tenant as {fullName?:string}|undefined;
  if(store.notify&&propertyView?.owner?.id){
   const tenantName=tenantView?.fullName||'A tenant';
   const propertyTitle=propertyView.title||'your property';
   void store.notify({
    userId:propertyView.owner.id,
    title:'New Visit Request',
    message:tenantName+' requested a property visit.',
    pushBody:tenantName+' requested a property visit for "'+propertyTitle+'".',
    type:'VISIT_REQUEST',
    data:{propertyId:visit.propertyId,visitId:visit.id},
   }).catch(()=>undefined);
  }
  return c.json({success:true,message:'Visit booked successfully.',data:visit},201);
 };
}
export function createListPropertyVisitsHandler(store:PropertyVisitsStore){
 return async(c:RouteContext)=>{
  const u=user(c); const visits=await store.listTenantVisits(u.role==='ADMIN'?null:u.id);
  return c.json({success:true,total:visits.length,visits});
 };
}
export function createOwnerPropertyVisitsHandler(store:PropertyVisitsStore){
 return async(c:RouteContext)=>{
  const u=user(c);
  const visits=await store.listOwnerVisits(u.id);
  return c.json({success:true,total:visits.length,visits});
 };
}
export function createGetPropertyVisitHandler(store:PropertyVisitsStore){
 return async(c:RouteContext)=>{
  const u=user(c),id=c.req.param('id');
  if(!id||id.length>128)throw new ApiError('not_found','Visit not found.');
  const visit=await store.findVisitForParticipant(id);
  if(!visit)throw new ApiError('not_found','Visit not found.');
  authorized(visit,u);
  return c.json({success:true,data:visit});
 };
}

export function createUpdatePropertyVisitHandler(store:PropertyVisitsStore){
 return async(c:RouteContext)=>{
  const u=user(c),id=c.req.param('id');
  if(!id||id.length>128)throw new ApiError('not_found','Visit not found.');
  const visit=await store.findVisitForParticipant(id);
  if(!visit)throw new ApiError('not_found','Visit not found.');
  authorized(visit,u);
  if(visit.status!=='PENDING')throw new ApiError('bad_request','Only pending visits can be updated.');
  let body:unknown;try{body=await c.req.json();}catch{throw new ApiError('bad_request','A valid JSON body is required.');}
  if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('bad_request','A valid request body is required.');
  const b=body as Record<string,unknown>;
  if(Object.keys(b).some(k=>!['propertyId','visitDate','notes'].includes(k)))throw new ApiError('bad_request','Unknown request fields are not allowed.');
  const patch:{visitDate?:Date;notes?:string|null}={};
  if(b.visitDate!==undefined){
   if(typeof b.visitDate!=='string'||!/^\\d{4}-\\d{2}-\\d{2}T/.test(b.visitDate))throw new ApiError('bad_request','A valid ISO visitDate is required.');
   const date=new Date(b.visitDate);if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now())throw new ApiError('bad_request','Visit date must be in the future.');
   patch.visitDate=date;
  }
  if(b.notes!==undefined){if(b.notes!==null&&(typeof b.notes!=='string'||b.notes.length>500))throw new ApiError('bad_request','Notes must be a string of at most 500 characters.');patch.notes=b.notes as string|null;}
  if(!Object.keys(patch).length)throw new ApiError('bad_request','At least one visit field must be supplied.');
  const updated=await store.updatePendingVisit(id,patch);
  if(!updated)throw new ApiError('conflict','Visit status changed; refresh and try again.');
  return c.json({success:true,message:'Visit updated successfully.',data:updated});
 };
}
export function createDeletePropertyVisitHandler(store:PropertyVisitsStore){
 return async(c:RouteContext)=>{
  const u=user(c),id=c.req.param('id');
  if(!id||id.length>128)throw new ApiError('not_found','Visit not found.');
  const visit=await store.findVisitForParticipant(id);
  if(!visit)throw new ApiError('not_found','Visit not found.');
  authorized(visit,u);
  if(!await store.deleteVisit(id))throw new ApiError('conflict','Visit changed; refresh and try again.');
  return c.json({success:true,message:'Visit deleted successfully.'});
 };
}
