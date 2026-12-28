import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createDeletePropertyHandler } from './delete-property-route';
export async function runDeletePropertySyntheticTests():Promise<Record<string,boolean>>{
 let role='OWNER',principal='owner-1',archived=0;
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.delete('/properties/:id',async(c,next)=>{c.set('applicationUser',{id:principal,role});await next();},createDeletePropertyHandler({
  findProperty:async(id)=>id==='missing'?null:{id,ownerId:'owner-1'},
  archiveProperty:async()=>{archived++;},
 }));
 const own=await app.request('/properties/p1',{method:'DELETE'});const ownerCanDelete=own.status===200&&archived===1;
 role='USER';principal='intruder';const denied=await app.request('/properties/p1',{method:'DELETE'});const otherOwnerDenied=denied.status===403&&archived===1;
 role='ADMIN';principal='admin-1';const admin=await app.request('/properties/p1',{method:'DELETE'});const adminCanDelete=admin.status===200&&archived===2;
 const missing=await app.request('/properties/missing',{method:'DELETE'});const missingRejected=missing.status===404&&archived===2;
 return {ownerCanDelete,otherOwnerDenied,adminCanDelete,missingRejected};
}
