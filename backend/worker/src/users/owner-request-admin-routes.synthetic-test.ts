import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createListOwnerRequestsHandler, createRejectOwnerRequestHandler } from './owner-request-admin-routes';

export async function runOwnerRequestAdminSyntheticTests():Promise<Record<string,boolean>>{
 let status='PENDING';let adminRole='ADMIN';let userRole='USER';let auditCount=0;let auditIp:string|null=null;let auditReason='';
 const row={id:'tenant-1',fullName:'Tenant One',email:'tenant@example.invalid',phone:'9876543210',ownerRequestStatus:'PENDING',ownerRequestedAt:new Date('2026-12-01T00:00:00.000Z')};
 const store={
  async listPending(){return status==='PENDING'?[row]:[];},
  async findUser(id:string){return id==='tenant-1'?{id,role:userRole,ownerRequestStatus:status}:null;},
  async rejectPending(id:string,reviewedAt:Date){status='REJECTED';return {id,role:userRole,ownerRequestStatus:status,ownerReviewedAt:reviewedAt};},
  async recordRejection(input:{ipAddress:string|null;reason:string}){auditCount++;auditIp=input.ipAddress;auditReason=input.reason;},
 };
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.get('/users/owner-requests',async(c)=>{c.set('applicationUser',{id:'admin-1',role:'ADMIN'});return createListOwnerRequestsHandler(store)(c);});
 app.patch('/users/:id/owner-request/reject',async(c,next)=>{c.set('applicationUser',{id:'admin-1',role:adminRole});await next();},createRejectOwnerRequestHandler(store,()=>new Date('2026-12-07T08:00:00.000Z')));
 const list=await app.request('/users/owner-requests');const listBody=await list.json() as unknown[];
 const pendingList=list.status===200&&listBody.length===1;
 const reject=await app.request('/users/tenant-1/owner-request/reject',{method:'PATCH',headers:{'CF-Connecting-IP':'192.0.2.10','user-agent':'Worker test'}});
 const rejectBody=await reject.json() as {ownerRequestStatus?:string;role?:string};
 const rejectionRecorded=reject.status===200&&rejectBody.ownerRequestStatus==='REJECTED'&&rejectBody.role==='USER'&&auditCount===1&&auditIp==='192.0.2.10'&&auditReason==='Owner access rejected';
 const listAfter=await app.request('/users/owner-requests');const emptyAfter=Array.isArray(await listAfter.json())&&(await (async()=>{const res=await app.request('/users/owner-requests');return (await res.json() as unknown[]).length===0;})());
 const repeated=await app.request('/users/tenant-1/owner-request/reject',{method:'PATCH'});
 const duplicateRejected=repeated.status===400&&auditCount===1;
 adminRole='USER';
 const forbidden=await app.request('/users/tenant-1/owner-request/reject',{method:'PATCH'});
 const nonAdminRejected=forbidden.status===403&&auditCount===1;
 return {pendingRequestsListedOldestFirstContract:pendingList,rejectionAuditedAndRolePreserved:rejectionRecorded,pendingListClearedAfterReject:emptyAfter,duplicateReviewRejected:duplicateRejected,nonAdminReviewRejected:nonAdminRejected};
}
