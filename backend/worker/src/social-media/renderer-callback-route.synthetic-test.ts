import { rendererCallbackSigningPayload } from './renderer-callback-auth';
import { handleTrustedRendererCallback, type RendererCallbackStore } from './renderer-callback-route';

async function signedRequest(secret:string,body:unknown,nonce:string):Promise<Request>{
 const timestamp=String(Math.floor(Date.parse('2026-12-09T12:00:00.000Z')/1000));
 const request=new Request('https://worker.test/internal/renderer/callback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const payload=await rendererCallbackSigningPayload(request,timestamp,nonce);
 const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))),b=>b.toString(16).padStart(2,'0')).join('');
 return new Request(request.url,{method:'POST',headers:{'Content-Type':'application/json','X-Render-Timestamp':timestamp,'X-Render-Nonce':nonce,'X-Render-Signature':signature},body:JSON.stringify(body)});
}
export async function runRendererCallbackRouteSyntheticTests():Promise<Record<string,boolean>>{
 const secret='local-renderer-callback-secret-with-more-than-32-bytes';
 const now=new Date('2026-12-09T12:00:00.000Z');
 let completed:Record<string,unknown>|null=null;
 let failed:Record<string,unknown>|null=null;
 let deletedKeys:string[]=[];
 const store:RendererCallbackStore={
  findLeasedJob:async(jobId,leaseToken)=>jobId==='job_123'&&leaseToken==='a'.repeat(32)?{propertyId:'property_123',attempts:2}:null,
  complete:async input=>{completed=input;return true;},
  fail:async input=>{failed=input;return 'RETRY';},
  isOutputReferenced:async()=>false,
 };
 const bucket={head:async(key:string)=>key==='properties/property_123/generated-reels/job_123-2.mp4'?{size:12345,httpMetadata:{contentType:'video/mp4'}}:null,delete:async(key:string)=>{deletedKeys.push(key);}};
 const nonce='callback_nonce_123456789';
 const successBody={jobId:'job_123',leaseToken:'a'.repeat(32),outcome:'SUCCEEDED'};
 const success=await handleTrustedRendererCallback(await signedRequest(secret,successBody,nonce),secret,store,bucket,now);
 const successUsesDerivedKey=completed?.objectKey==='properties/property_123/generated-reels/job_123-2.mp4';
 const successUsesR2VerifiedSize=completed?.byteSize===12345;
 completed=null;
 const failedBody={jobId:'job_123',leaseToken:'a'.repeat(32),outcome:'FAILED',errorCode:'RENDER_FAILED'};
 const failure=await handleTrustedRendererCallback(await signedRequest(secret,failedBody,'callback_nonce_223456789'),secret,store,bucket,now);
 const referencedStore={...store,isOutputReferenced:async()=>true};
 const referencedDeleteCount=deletedKeys.length;
 await handleTrustedRendererCallback(await signedRequest(secret,failedBody,'callback_nonce_823456789'),secret,referencedStore,bucket,now);
 const referencedOutputPreserved=deletedKeys.length===referencedDeleteCount;
 const invalid=await handleTrustedRendererCallback(new Request('https://worker.test/internal/renderer/callback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(successBody)}),secret,store,bucket,now);
 const missingContentType=await handleTrustedRendererCallback(new Request('https://worker.test/internal/renderer/callback',{method:'POST',body:JSON.stringify(successBody)}),secret,store,bucket,now);
 const wrongContentType=await handleTrustedRendererCallback(new Request('https://worker.test/internal/renderer/callback',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(successBody)}),secret,store,bucket,now);
 const missingObject=await handleTrustedRendererCallback(await signedRequest(secret,successBody,'callback_nonce_323456789'),secret,store,{head:async()=>null},now);
 const wrongType=await handleTrustedRendererCallback(await signedRequest(secret,successBody,'callback_nonce_623456789'),secret,store,{head:async()=>({size:12345,httpMetadata:{contentType:'video/quicktime'}})},now);
 const tooLarge=await handleTrustedRendererCallback(await signedRequest(secret,successBody,'callback_nonce_723456789'),secret,store,{head:async()=>({size:500*1024*1024+1,httpMetadata:{contentType:'video/mp4'}})},now);
 const leaseLostStore={...store,findLeasedJob:async()=>null};
 const replay=await handleTrustedRendererCallback(await signedRequest(secret,successBody,'callback_nonce_423456789'),secret,leaseLostStore,bucket,now);
 const unknownField=await handleTrustedRendererCallback(await signedRequest(secret,{...successBody,objectKey:'attacker/key.mp4'},'callback_nonce_523456789'),secret,store,bucket,now);
 const checks={
  successfulCallbackCompletesOnlyAfterR2Head:success.status===200&&successUsesDerivedKey&&successUsesR2VerifiedSize,
  failedCallbackUsesSafeFailureProcessor:failure.status===200&&failed?.errorCode==='RENDER_FAILED',
  failedAttemptOutputDeletedOnlyAfterLeaseFailure:deletedKeys.includes('properties/property_123/generated-reels/job_123-2.mp4'),
  databaseReferencedOutputNeverDeleted:referencedOutputPreserved,
  invalidSignatureRejected:invalid.status===401,
  nonJsonCallbackRejected:missingContentType.status===415&&wrongContentType.status===415,
  missingR2ObjectRejected:missingObject.status===422&&completed===null,
  wrongR2ContentTypeRejected:wrongType.status===422,
  oversizedR2OutputRejected:tooLarge.status===422,
  consumedOrExpiredLeaseRejected:replay.status===409,
  rendererCannotChooseObjectKey:unknownField.status===400,
 };
 if(Object.values(checks).some(v=>!v))throw new Error('Renderer callback route synthetic test failed');
 return checks;
}
