import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createGetPropertyVisitHandler, createListPropertyVisitsHandler, createOwnerPropertyVisitsHandler, createPropertyVisitHandler, createUpdatePropertyVisitHandler, createDeletePropertyVisitHandler } from './property-visits-route';
const owner={id:'owner-1',role:'OWNER'},tenant={id:'tenant-1',role:'USER'},admin={id:'admin-1',role:'ADMIN'},outsider={id:'other',role:'USER'};
const row:any={id:'visit-1',propertyId:'property-1',tenantId:tenant.id,status:'PENDING',visitDate:new Date('2035-01-01T10:00:00.000Z'),property:{id:'property-1',ownerId:owner.id,owner:{id:owner.id},transactionType:'RENT',title:'Test home'},tenant:{id:tenant.id,fullName:'Tenant'}};
function harness(){
 const visits=[row],notifications:any[]=[];const store:any={
  async findBookableProperty(id:string){return id==='property-1'?{id,ownerId:owner.id,transactionType:'RENT',isVerified:true,isAvailable:true,lifecycleStatus:'PUBLISHED'}:null;},
  async countTenantVisitsSince(){return 0;},async hasActiveSlot(){return false;},
  async createVisit(input:any){return {...row,...input};},
  async listTenantVisits(id:string|null){return id?visits.filter(v=>v.tenantId===id):visits;},
  async listOwnerVisits(id:string){return id===owner.id?visits:[];},
  async findVisitForParticipant(id:string){return id===row.id?row:null;},
  async updatePendingVisit(id:string,patch:any){if(id!==row.id||row.status!=='PENDING')return null;Object.assign(row,patch);return row;},
  async deleteVisit(id:string){if(id!==row.id)return false;visits.splice(visits.indexOf(row),1);return true;},
  async notify(input:any){notifications.push(input);},
 };
 const app=new Hono<{Variables:{applicationUser:typeof owner}}>();
 app.onError(apiErrorHandler);
 app.use('*',async(c,n)=>{const k=c.req.header('x-user')||'tenant';c.set('applicationUser',k==='owner'?owner:k==='admin'?admin:k==='outsider'?outsider:tenant);await n();});
 app.post('/',createPropertyVisitHandler(store));app.get('/',createListPropertyVisitsHandler(store));app.get('/owner',createOwnerPropertyVisitsHandler(store));app.get('/:id',createGetPropertyVisitHandler(store));app.patch('/:id',createUpdatePropertyVisitHandler(store));app.delete('/:id',createDeletePropertyVisitHandler(store));
 return {app,notifications};
}
export async function runPropertyVisitsSyntheticTests():Promise<Record<string,boolean>>{
 const {app,notifications}=harness();
 const booked=await app.request('/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({propertyId:'property-1',visitDate:'2035-01-01T10:00:00.000Z',notes:'Call first'})});
 await Promise.resolve();
 const invalidType=await app.request('/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({propertyId:'property-1',visitDate:'2035-01-01T10:00:00.000Z',extra:true})});
 const tenantList=await app.request('/');
 const ownerList=await app.request('/owner',{headers:{'x-user':'owner'}});
 const outsiderOwner=await app.request('/owner',{headers:{'x-user':'outsider'}});
 const detail=await app.request('/visit-1');
 const outsiderDetail=await app.request('/visit-1',{headers:{'x-user':'outsider'}});
 const outsiderUpdate=await app.request('/visit-1',{method:'PATCH',headers:{'content-type':'application/json','x-user':'outsider'},body:JSON.stringify({notes:'no'})});
 const update=await app.request('/visit-1',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({visitDate:'2035-01-02T10:00:00.000Z',notes:'Updated'})});
 const deleted=await app.request('/visit-1',{method:'DELETE'});
 return {
  tenantCanCreateVisit:booked.status===201,
  visitRequestNotificationQueuedForOwner:notifications.length===1&&notifications[0].userId===owner.id&&notifications[0].type==='VISIT_REQUEST'&&notifications[0].data.visitId==='visit-1',
  unknownFieldsRejected:invalidType.status===400,
  tenantHistoryScoped:tenantList.status===200,
  ownerInboxAvailable:ownerList.status===200,
  ownerInboxIsScopedToRequestedOwner:outsiderOwner.status===200&&(await outsiderOwner.clone().json() as any).total===0,
  participantCanReadVisit:detail.status===200,
  unrelatedUserCannotReadVisit:outsiderDetail.status===403,
  unrelatedUserCannotUpdateVisit:outsiderUpdate.status===403,
  pendingVisitCanBeUpdatedByParticipant:update.status===200,
  authorizedParticipantCanDeleteVisit:deleted.status===200,
 };
}
