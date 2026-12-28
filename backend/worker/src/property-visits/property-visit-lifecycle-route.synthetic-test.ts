import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import {
 createApprovePropertyVisitHandler, createCancelPropertyVisitHandler,
 createCompletePropertyVisitHandler, createRejectPropertyVisitHandler,
} from './property-visit-lifecycle-route';

type Visit={id:string;tenantId:string;status:'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'|'COMPLETED';property:{ownerId:string}};
const owner={id:'owner-a',role:'OWNER'}, tenant={id:'tenant-a',role:'USER'}, outsider={id:'outsider',role:'USER'}, admin={id:'admin-a',role:'ADMIN'};
function harness(initial:Visit){
 let row:Visit={...initial,property:{...initial.property}}, forcedConflict=false;const notifications:any[]=[];
 const store:any={
  async findVisit(id:string){return id===row.id?row:null;},
  async transition(_id:string,expected:string,next:string){if(forcedConflict){forcedConflict=false;return false;}if(row.status!==expected)return false;row={...row,status:next as Visit['status']};return true;},
  async getVisit(){return {id:row.id,tenantId:row.tenantId,status:row.status,property:{id:'property-a',title:'Test home',ownerId:row.property.ownerId},tenant:{id:row.tenantId,fullName:'Tenant'}};},
  async notify(input:any){notifications.push(input);},
 };
 const app=new Hono<{Variables:{applicationUser:typeof owner}}>();
 app.onError(apiErrorHandler);
 app.use('*',async(c,n)=>{const who=c.req.header('x-user')||'owner';c.set('applicationUser',who==='tenant'?tenant:who==='outsider'?outsider:who==='admin'?admin:owner);await n();});
 app.patch('/:id/approve',createApprovePropertyVisitHandler(store));
 app.patch('/:id/reject',createRejectPropertyVisitHandler(store));
 app.patch('/:id/complete',createCompletePropertyVisitHandler(store));
 app.patch('/:id/cancel',createCancelPropertyVisitHandler(store));
 return {app,store,notifications,get row(){return row;},conflict(){forcedConflict=true;}};
}
const base=():Visit=>({id:'visit-a',tenantId:'tenant-a',status:'PENDING',property:{ownerId:'owner-a'}});
export async function runPropertyVisitLifecycleSyntheticTests():Promise<Record<string,boolean>>{
 const approve=harness(base());const a=await approve.app.request('/visit-a/approve',{method:'PATCH'});const ab:any=await a.json();
 const tenantApprove=harness(base());const ta=await tenantApprove.app.request('/visit-a/approve',{method:'PATCH',headers:{'x-user':'tenant'}});
 const reject=harness(base());const r=await reject.app.request('/visit-a/reject',{method:'PATCH'});
 const complete=harness({...base(),status:'APPROVED'});const c=await complete.app.request('/visit-a/complete',{method:'PATCH'});
 const cancel=harness(base());const x=await cancel.app.request('/visit-a/cancel',{method:'PATCH',headers:{'x-user':'tenant'}});
 const terminal=harness({...base(),status:'COMPLETED'});const tc=await terminal.app.request('/visit-a/cancel',{method:'PATCH'});
 const outsiderCase=harness(base());const o=await outsiderCase.app.request('/visit-a/cancel',{method:'PATCH',headers:{'x-user':'outsider'}});
 const race=harness(base());race.conflict();const rc=await race.app.request('/visit-a/approve',{method:'PATCH'});
 const missing=harness(base());const m=await missing.app.request('/missing/approve',{method:'PATCH'});
 return {
  ownerCanApprovePending:a.status===200&&ab.data.status==='APPROVED',
  approvalNotificationQueuedForTenant:approve.notifications.length===1&&approve.notifications[0].userId===tenant.id&&approve.notifications[0].type==='VISIT_APPROVED',
  tenantCannotApprove:ta.status===403,
  ownerCanRejectPending:r.status===200&&reject.row.status==='REJECTED',
  ownerCanCompleteApproved:c.status===200&&complete.row.status==='COMPLETED',
  tenantCanCancelActiveVisit:x.status===200&&cancel.row.status==='CANCELLED',
  cancellationNotificationQueuedForOwner:cancel.notifications.length===1&&cancel.notifications[0].userId===owner.id&&cancel.notifications[0].type==='VISIT_CANCELLED',
  completedVisitCannotBeCancelled:tc.status===400,
  unrelatedUserCannotCancel:o.status===403,
  concurrentStatusChangeReturnsConflict:rc.status===409&&race.row.status==='PENDING',
  missingVisitIsConcealed:m.status===404,
 };
}
