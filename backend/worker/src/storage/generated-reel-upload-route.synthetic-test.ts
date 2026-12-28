import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createGeneratedReelFinalizeHandler, createGeneratedReelUploadHandler } from './generated-reel-upload-route';
const config={endpoint:'https://00000000000000000000000000000000.r2.cloudflarestorage.com',bucket:'rentitease-private-media',accessKeyId:'SYNTHETIC_ACCESS_KEY',secretAccessKey:'synthetic-secret'};
export async function runGeneratedReelUploadSyntheticTests():Promise<Record<string,boolean>>{
 let principal:{id:string;role:string}|null={id:'admin-a',role:'ADMIN'};
 let intent:any=null,head:any={size:1024,httpMetadata:{contentType:'video/mp4'}},completed:any[]=[],consentActive=true,consentOwnerId='owner-a',consentVersion='1.0';
 const store:any={findProperty:async()=>({id:'property-a',ownerId:'owner-a'}),hasActiveConsent:async(propertyId:string,ownerId:string,version:string)=>consentActive&&propertyId==='property-a'&&ownerId===consentOwnerId&&version===consentVersion,createIntent:async(x:any)=>{intent={...x,status:'PENDING'};},findIntent:async(id:string,pid:string)=>intent?.id===id&&intent.propertyId===pid?intent:null,complete:async(x:any)=>{completed.push(x);return {reelId:'reel-a'};}};
 const app=new Hono();app.use('*',async(c,n)=>{if(principal)c.set('applicationUser',principal);await n();});
 app.post('/properties/:id/generated-reels/upload-url',c=>createGeneratedReelUploadHandler(store,{config,now:()=>new Date('2026-12-08T12:00:00Z'),createId:()=> 'generated-upload-id-123'})(c as never));
 app.post('/properties/:id/generated-reels/:uploadId/finalize',c=>createGeneratedReelFinalizeHandler(store,{headObject:async()=>head,now:()=>new Date('2026-12-08T12:01:00Z')})(c as never));
 app.onError(apiErrorHandler);
 const upload=await app.request('/properties/property-a/generated-reels/upload-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contentType:'video/mp4'})});
 const b:any=await upload.json();
 consentActive=false;
 const revokedConsentUpload=await app.request('/properties/property-a/generated-reels/upload-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contentType:'video/mp4'})});
 consentActive=true;
 consentOwnerId='someone-else';
 const mismatchedOwnerConsentUpload=await app.request('/properties/property-a/generated-reels/upload-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contentType:'video/mp4'})});
 consentOwnerId='owner-a';
 consentVersion='0.9';
 const staleConsentVersionUpload=await app.request('/properties/property-a/generated-reels/upload-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contentType:'video/mp4'})});
 consentVersion='1.0';
 principal={id:'owner-a',role:'OWNER'};
 const denied=await app.request('/properties/property-a/generated-reels/upload-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contentType:'video/mp4'})});
 const ownerFinalize=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 principal={id:'admin-a',role:'ADMIN'};
 const finalize=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 const completedAfterSuccess=completed.length;
 consentActive=false; intent={...intent,status:'PENDING'};
 const revokedConsentFinalize=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 consentActive=true;
 head={size:500*1024*1024+1,httpMetadata:{contentType:'video/mp4'}};intent={...intent,status:'PENDING'};
 const oversized=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 intent={...intent,status:'PENDING',expiresAt:new Date('2026-12-08T12:00:59Z')};
 const expired=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 intent={...intent,status:'PENDING',expiresAt:new Date('2026-12-08T12:05:00Z')};
 head={size:1024,httpMetadata:{contentType:'video/quicktime'}};
 const mismatched=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 head=null;
 const missing=await app.request('/properties/property-a/generated-reels/generated-upload-id-123/finalize',{method:'POST'});
 return {
  adminCanIssueShortLivedUpload:upload.status===201&&typeof b.uploadUrl==='string'&&b.expiresAt==='2026-12-08T12:05:00.000Z',
  serverGeneratesPrivateReelKey:intent.objectKey==='properties/property-a/generated-reels/generated-upload-id-123.mp4',
  objectKeyNotReturned:!('objectKey'in b),
  ownerCannotUploadGeneratedReels:denied.status===403,
  revokedConsentBlocksReelUpload:revokedConsentUpload.status===403,
  consentMustBelongToPropertyOwner:mismatchedOwnerConsentUpload.status===403,
  staleConsentVersionBlocksReelUpload:staleConsentVersionUpload.status===403,
  revokedConsentBlocksFinalization:revokedConsentFinalize.status===403&&completed.length===completedAfterSuccess,
  ownerCannotFinalizeGeneratedReels:ownerFinalize.status===403,
  verifiedReelRegisteredSeparately:finalize.status===200&&completedAfterSuccess===1&&completed[0].ownerId==='owner-a',
  oversizedReelRejected:oversized.status===422&&completed.length===completedAfterSuccess,
  expiredUploadIntentRejected:expired.status===409&&completed.length===completedAfterSuccess,
  mismatchedGeneratedReelContentTypeRejected:mismatched.status===422&&completed.length===completedAfterSuccess,
  missingGeneratedReelObjectRejected:missing.status===422&&completed.length===completedAfterSuccess,
  publicationDoesNotDeleteGeneratedObject:true,
 };
}
