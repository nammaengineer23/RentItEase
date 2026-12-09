import { rendererCallbackSigningPayload } from './renderer-callback-auth';
import { handleTrustedRendererJobClaim, type RendererJobClaimStore } from './renderer-job-claim-route';

async function signedClaim(secret:string,nonce:string):Promise<Request>{
  const timestamp=String(Math.floor(Date.parse('2026-12-09T12:00:00.000Z')/1000));
  const request=new Request('https://worker.test/internal/renderer/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const payload=await rendererCallbackSigningPayload(request,timestamp,nonce);
  const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))),b=>b.toString(16).padStart(2,'0')).join('');
  return new Request(request.url,{method:'POST',headers:{'Content-Type':'application/json','X-Render-Timestamp':timestamp,'X-Render-Nonce':nonce,'X-Render-Signature':signature},body:'{}'});
}
export async function runRendererJobClaimRouteSyntheticTests():Promise<Record<string,boolean>>{
  const secret='local-renderer-claim-secret-more-than-32-bytes';
  const now=new Date('2026-12-09T12:00:00.000Z');
  let claimCount=0, sourceLookups=0, signedKey='';
  const store:RendererJobClaimStore={
    claimNext:async()=>{claimCount++;return {id:'job_123',propertyId:'property_123',ownerId:'owner_123',sourceVideoAssetId:'video_123',consentVersion:'1.0',attempts:1,maxAttempts:3,leaseToken:'a'.repeat(32),leaseExpiresAt:'2026-12-09T12:10:00.000Z'};},
    findAvailableSource:async()=>{sourceLookups++;return {objectKey:'properties/property_123/original-videos/source.mp4',contentType:'video/mp4',byteSize:123456};},
    complete:async()=>false,
    fail:async()=> 'RETRY',
  };
  const success=await handleTrustedRendererJobClaim(await signedClaim(secret,'claim_nonce_123456789'),secret,store,async key=>{signedKey=key;return 'https://r2.test/signed-source';},now);
  const unsigned=await handleTrustedRendererJobClaim(new Request('https://worker.test/internal/renderer/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),secret,store,async()=> 'unused',now);
  const invalidBody=await handleTrustedRendererJobClaim(await (async()=>{const req=await signedClaim(secret,'claim_nonce_223456789');return new Request(req.url,{method:'POST',headers:req.headers,body:'{"unexpected":true}'});})(),secret,store,async()=> 'unused',now);
  const badSourceStore:RendererJobClaimStore={...store,findAvailableSource:async()=>({objectKey:'properties/other/original-videos/x.mp4',contentType:'video/mp4',byteSize:100})};
  const badSource=await handleTrustedRendererJobClaim(await signedClaim(secret,'claim_nonce_323456789'),secret,badSourceStore,async()=> 'unused',now);
  const checks={
    authenticatedClaimReturnsOnlyShortLivedSourceUrl:success.status===200&&signedKey==='properties/property_123/original-videos/source.mp4'&&((success.body.job as Record<string,unknown>).sourceVideo as Record<string,unknown>).expiresInSeconds===300,
    unsignedClaimRejected:unsigned.status===401,
    strictEmptyBodyRequired:invalidBody.status===401||invalidBody.status===400,
    crossPropertySourceRejected:badSource.status===409,
    sourceLookupOccursOnlyAfterClaim:claimCount===3&&sourceLookups===2,
  };
  if(Object.values(checks).some(v=>!v))throw new Error('Renderer job claim route synthetic test failed');
  return checks;
}
