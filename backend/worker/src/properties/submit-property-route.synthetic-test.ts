import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createSubmitPropertyHandler } from './submit-property-route';

export async function runSubmitPropertySyntheticTests():Promise<Record<string,boolean>>{
 let role='USER';let ownerId='owner-1';let status='DRAFT';let images=1;let submissions=0;let termsVersion='';
 const store={
  async findProperty(id:string){return id==='missing'?null:{id,ownerId,lifecycleStatus:status,title:'Test listing',transactionType:'RENT'};},
  async countImages(){return images;},
  async submitDraft(input:{termsVersion:string}){submissions++;termsVersion=input.termsVersion;status='SUBMITTED';return {id:'property-1',lifecycleStatus:status,isVerified:false,isAvailable:false};},
 };
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.post('/properties/:id/submit',async(c,next)=>{c.set('applicationUser',{id:'owner-1',role});await next();},createSubmitPropertyHandler(store,()=>new Date('2026-12-07T00:00:00.000Z')));
 const send= (id='property-1',body:unknown={accepted:true})=>app.request('/properties/'+id+'/submit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const submitted=await send();const submittedBody=await submitted.json() as {property?:Record<string,unknown>};
 const acceptedTermsSubmit=submitted.status===200&&submittedBody.property?.lifecycleStatus==='SUBMITTED'&&submittedBody.property?.isVerified===false&&submittedBody.property?.isAvailable===false;
 const versionRecorded=termsVersion==='1.0'&&submissions===1;
 status='DRAFT';images=0;const noPhoto=await send();const photoRequired=noPhoto.status===400&&submissions===1;
 images=1;const notAccepted=await send('property-1',{accepted:false});const termsRequired=notAccepted.status===400&&submissions===1;
 const unknownField=await send('property-1',{accepted:true,ownerId:'attacker'});const rejectsUnknownFields=unknownField.status===400&&submissions===1;
 ownerId='someone-else';const foreign=await send();const ownerOnly=foreign.status===403&&submissions===1;ownerId='owner-1';
 status='SUBMITTED';const repeat=await send();const draftOnly=repeat.status===403&&submissions===1;status='DRAFT';
 const missing=await send('missing');const missingRejected=missing.status===404&&submissions===1;
 role='ADMIN';const admin=await send();const adminRejected=admin.status===403&&submissions===1;
 return {acceptedTermsSubmit,versionRecorded,photoRequired,termsRequired,rejectsUnknownFields,ownerOnly,draftOnly,missingRejected,adminRejected};
}
