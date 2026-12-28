import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createUpdatePropertyHandler } from './update-property-route';
const existing={id:'p1',ownerId:'owner-1',lifecycleStatus:'PUBLISHED',transactionType:'RENT',price:25000,askingPrice:null,leaseTermMonths:null,leaseRenewalTerms:null,landArea:null,landAreaUnit:null,isVerified:true};
export async function runUpdatePropertySyntheticTests():Promise<Record<string,boolean>>{
 let role='OWNER',principal='owner-1',captured:Record<string,unknown>|null=null,simulateArchiveRace=false;
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.patch('/properties/:id',async(c,next)=>{c.set('applicationUser',{id:principal,role});await next();},createUpdatePropertyHandler({
  findProperty:async()=>existing,updateProperty:async({data})=>{if(simulateArchiveRace)return null;captured=data;return {id:'p1',...data};},
 }));
 const request=(body:unknown)=>app.request('/properties/p1',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const owner=await request({title:'Updated title'});
 const ownerReset=owner.status===200&&captured?.isVerified===false&&captured?.isAvailable===false&&captured?.lifecycleStatus==='DRAFT';
 role='USER';principal='intruder';const foreign=await request({title:'Nope'});const ownershipEnforced=foreign.status===403;
 role='OWNER';principal='owner-1';const publish=await request({isAvailable:true});const ownerCannotPublish=publish.status===403;
 const invalid=await request({unexpected:true});const unknownFieldsRejected=invalid.status===400;
 role='ADMIN';principal='admin-1';const admin=await request({title:'Admin edit'});const adminPreservesApproval=admin.status===200&&!('isVerified'in(captured??{}))&&!('lifecycleStatus'in(captured??{}));
 const amenities=await request({amenityIds:['wifi','parking']});const amenitiesReplaced=amenities.status===200&&Array.isArray((captured?.amenities as {create?:unknown[]})?.create);
 existing.lifecycleStatus='ARCHIVED';captured=null;
 const archived=await request({title:'Try to restore'});
 const archivedEditRejected=archived.status===409&&captured===null;
 role='ADMIN';principal='admin-1';const archivedAdminEdit=await request({title:'Admin bypass'});
 const archivedAdminEditRejected=archivedAdminEdit.status===409&&captured===null;
 existing.lifecycleStatus='PUBLISHED';simulateArchiveRace=true;captured=null;role='OWNER';principal='owner-1';
 const raced=await request({title:'Archive won race'});
 const archiveRaceRejected=raced.status===409&&captured===null;
 return {ownerReset,ownershipEnforced,ownerCannotPublish,unknownFieldsRejected,adminPreservesApproval,amenitiesReplaced,archivedEditRejected,archivedAdminEditRejected,archiveRaceRejected};
}
