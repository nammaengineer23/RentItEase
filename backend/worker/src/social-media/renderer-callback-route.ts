import { verifyTrustedRendererCallback } from './renderer-callback-auth';
import { completeLeasedReelRenderJob, failLeasedReelRenderJob, type ReelRenderJobCompletionStore } from './render-job-queue';

export interface RendererCallbackStore extends ReelRenderJobCompletionStore {
  findLeasedJob(jobId:string,leaseToken:string,now:string):Promise<{propertyId:string;attempts:number}|null>;
  isOutputReferenced?(objectKey:string):Promise<boolean>;
}
export interface RendererOutputBucket {
  head(key:string):Promise<{size:number;httpMetadata?:{contentType?:string}}|null>;
  delete?(key:string):Promise<void>;
}

async function deleteUnreferencedAttemptOutput(
  store:RendererCallbackStore,bucket:RendererOutputBucket|undefined,objectKey:string,
):Promise<void>{
  if(!bucket?.delete || !store.isOutputReferenced)return;
  try{
    // A FAILED callback first wins the job lease CAS. Once the job is no longer
    // PROCESSING, a competing completion cannot register this attempt's object.
    if(!(await store.isOutputReferenced(objectKey)))await bucket.delete(objectKey);
  }catch{
    // Cleanup is best-effort; a later orphan sweep can retry after a grace period.
  }
}
export interface RendererCallbackResponse {status:number;body:Record<string,unknown>}

const isRecord=(value:unknown):value is Record<string,unknown> =>
  typeof value==='object' && value!==null && !Array.isArray(value);

export async function handleTrustedRendererCallback(
  request:Request,
  secret:string|undefined,
  store:RendererCallbackStore,
  bucket:RendererOutputBucket|undefined,
  now=new Date(),
):Promise<RendererCallbackResponse>{
  if(request.method.toUpperCase()!=='POST')return {status:405,body:{status:'method_not_allowed'}};
  const contentType=(request.headers.get('Content-Type')??'').split(';',1)[0].trim().toLowerCase();
  if(contentType!=='application/json')return {status:415,body:{status:'unsupported_media_type'}};
  const auth=await verifyTrustedRendererCallback(request,secret,now);
  if(!auth.ok)return {status:auth.reason==='missing_secret'?503:401,body:{status:'unauthorized',reason:auth.reason}};
  let body:unknown;
  try{body=await request.json();}catch{return {status:400,body:{status:'invalid_json'}};}
  if(!isRecord(body) || Object.keys(body).some(key=>!['jobId','leaseToken','outcome','errorCode'].includes(key)) ||
     typeof body.jobId!=='string' || typeof body.leaseToken!=='string' ||
     !['SUCCEEDED','FAILED'].includes(String(body.outcome)) ||
     (body.outcome==='SUCCEEDED' && Object.hasOwn(body,'errorCode')) ||
     (body.outcome==='FAILED' && typeof body.errorCode!=='string')){
    return {status:400,body:{status:'invalid_callback'}};
  }
  const nowIso=now.toISOString();
  const job=await store.findLeasedJob(body.jobId,body.leaseToken,nowIso);
  if(!job)return {status:409,body:{status:'lease_lost'}};
  if(body.outcome==='FAILED'){
    const failed=await failLeasedReelRenderJob(store,{jobId:body.jobId,leaseToken:body.leaseToken,errorCode:body.errorCode as string},now);
    if(failed.status===200 && /^[A-Za-z0-9_-]{1,64}$/.test(job.propertyId) && Number.isSafeInteger(job.attempts) && job.attempts>=1){
      const objectKey=`properties/${job.propertyId}/generated-reels/${body.jobId}-${job.attempts}.mp4`;
      await deleteUnreferencedAttemptOutput(store,bucket,objectKey);
    }
    return failed;
  }
  if(!bucket)return {status:503,body:{status:'output_storage_unavailable'}};
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(job.propertyId) || !Number.isSafeInteger(job.attempts) || job.attempts<1){
    return {status:409,body:{status:'invalid_job_state'}};
  }
  // The renderer cannot choose an arbitrary R2 key. The Worker derives it from the
  // property and leased attempt, then verifies the actual R2 object before D1 registration.
  const objectKey=`properties/${job.propertyId}/generated-reels/${body.jobId}-${job.attempts}.mp4`;
  let output:{size:number;httpMetadata?:{contentType?:string}}|null;
  try{output=await bucket.head(objectKey);}catch{return {status:503,body:{status:'output_verification_unavailable'}};}
  if(!output || !Number.isSafeInteger(output.size) || output.size<1 || output.size>500*1024*1024 ||
     output.httpMetadata?.contentType!=='video/mp4'){
    return {status:422,body:{status:'output_not_verified'}};
  }
  return completeLeasedReelRenderJob(store,{
    jobId:body.jobId,leaseToken:body.leaseToken,objectKey,
    contentType:'video/mp4',byteSize:output.size,
  },now);
}
