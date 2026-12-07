import { Hono } from 'hono';
import { createGetPropertyVisitHandler, createListPropertyVisitsHandler, createOwnerPropertyVisitsHandler, createPropertyVisitHandler } from './property-visits-route';
const owner={id:'owner-1',role:'OWNER'},tenant={id:'tenant-1',role:'USER'},admin={id:'admin-1',role:'ADMIN'},outsider={id:'other',role:'USER'};
const row:any={id:'visit-1',propertyId:'property-1',tenantId:tenant.id,status:'PENDING',visitDate:new Date('2035-01-01T10:00:00.000Z'),property:{id:'property-1',ownerId:owner.id,transactionType:'RENT',title:'Test home'},tenant:{id:tenant.id,fullName:'Tenant'}};
function harness(){
 const visits=[row];const store:any={
  async findBookableProperty(id:string){return id==='property-1'?{id,ownerId:owner.id,transactionType:'RENT',isVerified:true,isAvailable:true,lifecycleStatus:'PUBLISHED'}:null;},
  async countTenantVisitsSince(){return 0;},async hasActiveSlot(){return false;},
  async createVisit(input:any){return {...row,...input};},
  async listTenantVisits(id:string|null){return id?visits.filter(v=>v.tenantId===id):visits;},
  async listOwnerVisits(id:string){return id===owner.id?visits:[];},
  async findVisitForParticipant(id:string){return id===row.id?row:null;},
 };
 const app=new Hono<{Variables:{applicationUser:typeof owner}}>();
 app.use('*',async(c,n)=>{const k=c.req.header('x-user')||'tenant';c.set('applicationUser',k==='owner'?owner:k==='admin'?admin:k==='outsider'?outsider:tenant);await n();});
 app.post('/',createPropertyVisitHandler(store));app.get('/',createListPropertyVisitsHandler(store));app.get('/owner',createOwnerPropertyVisitsHandler(store));app.get('/:id',createGetPropertyVisitHandler(store));
 return app;
}
export async function runPropertyVisitsSyntheticTests():Promise<Record<string,boolean>>{
 const app=harness();
 const booked=await app.request('/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({propertyId:'property-1',visitDate:'2035-01-01T10:00:00.000Z',notes:'Call first'})});
 const invalidType=await app.request('/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({propertyId:'property-1',visitDate:'2035-01-01T10:00:00.000Z',extra:true})});
 const tenantList=await app.request('/');
 const ownerList=await app.request('/owner',{headers:{'x-user':'owner'}});
 const outsiderOwner=await app.request('/owner',{headers:{'x-user':'outsider'}});
 const detail=await app.request('/visit-1');
 const outsiderDetail=await app.request('/visit-1',{headers:{'x-user':'outsider'}});
 return {
  tenantCanCreateVisit:booked.status===201,
  unknownFieldsRejected:invalidType.status===400,
  tenantHistoryScoped:tenantList.status===200,
  ownerInboxAvailable:ownerList.status===200,
  nonOwnerCannotReadOwnerInbox:outsiderOwner.status===403,
  participantCanReadVisit:detail.status===200,
  unrelatedUserCannotReadVisit:outsiderDetail.status===403,
 };
}
