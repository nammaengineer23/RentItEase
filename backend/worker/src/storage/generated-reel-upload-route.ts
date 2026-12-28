import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { createR2PresignedPutUrl, type R2PresignConfig } from './r2-presigner';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type Intent = { id:string; propertyId:string; ownerId:string; objectKey:string; contentType:string; expiresAt:Date };
export interface GeneratedReelUploadStore {
  findProperty(propertyId:string):Promise<{id:string;ownerId:string}|null>;
  hasActiveConsent(propertyId:string,ownerId:string,consentVersion:string):Promise<boolean>;
  createIntent(input:Intent):Promise<void>;
}
export interface GeneratedReelFinalizeStore {
  findIntent(uploadId:string,propertyId:string):Promise<Intent & {status:string}|null>;
  complete(input:{uploadId:string;propertyId:string;ownerId:string;objectKey:string;contentType:string;byteSize:number;expiresAt:Date}):Promise<{reelId:string}>;
}
export interface GeneratedReelUploadOptions { config:R2PresignConfig; now?:()=>Date; createId?:()=>string; }
export function createGeneratedReelUploadHandler(store:GeneratedReelUploadStore,options:GeneratedReelUploadOptions){
 return async (c:RouteContext)=>{
  const user=c.get('applicationUser');
  if(!user?.id)throw new ApiError('unauthorized','Authentication required.');
  // Until a trusted automated renderer is connected, only ADMIN may register generated output.
  if(user.role!=='ADMIN')throw new ApiError('forbidden','Only an administrator or trusted reel-generation service may upload generated reels.');
  const propertyId=c.req.param('id');
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId))throw new ApiError('not_found','Property not found.');
  const property=await store.findProperty(propertyId);
  if(!property)throw new ApiError('not_found','Property not found.');
  if (!(await store.hasActiveConsent(property.id, property.ownerId, '1.0'))) throw new ApiError('forbidden','Active owner social-marketing consent version 1.0 is required.');
  const body=await c.req.json().catch(()=>null) as Record<string,unknown>|null;
  if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>k!=='contentType'))throw new ApiError('bad_request','Only contentType is accepted.');
  const contentType=body.contentType;
  if(typeof contentType!=='string'||!['video/mp4','video/quicktime','video/x-m4v'].includes(contentType))throw new ApiError('bad_request','Unsupported generated-reel content type.');
  const now=(options.now??(()=>new Date()))(), id=(options.createId??(()=>crypto.randomUUID()))();
  if(!/^[A-Za-z0-9_-]{16,64}$/.test(id))throw new Error('Unsafe generated-reel upload ID.');
  const extension=contentType==='video/mp4'?'mp4':contentType==='video/quicktime'?'mov':'m4v';
  const objectKey='properties/'+property.id+'/generated-reels/'+id+'.'+extension;
  const expiresAt=new Date(now.getTime()+5*60*1000);
  const signed=await createR2PresignedPutUrl(options.config,objectKey,contentType,{now,expiresInSeconds:300});
  await store.createIntent({id,propertyId:property.id,ownerId:property.ownerId,objectKey,contentType,expiresAt});
  return c.json({success:true,uploadId:id,uploadUrl:signed.url,headers:signed.headers,expiresAt:expiresAt.toISOString()},201);
 };
}
export function createGeneratedReelFinalizeHandler(store:GeneratedReelFinalizeStore,options:{headObject:(key:string)=>Promise<{size:number;httpMetadata?:{contentType?:string}}|null>;now?:()=>Date}){
 return async (c:RouteContext)=>{
  const user=c.get('applicationUser');
  if(!user?.id)throw new ApiError('unauthorized','Authentication required.');
  if(user.role!=='ADMIN')throw new ApiError('forbidden','Only an administrator or trusted reel-generation service may finalize generated reels.');
  const propertyId=c.req.param('id'),uploadId=c.req.param('uploadId');
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId)||!/^[A-Za-z0-9_-]{16,64}$/.test(uploadId))throw new ApiError('not_found','Upload intent not found.');
  const intent=await store.findIntent(uploadId,propertyId);
  if(!intent)throw new ApiError('not_found','Upload intent not found.');
  if(intent.status!=='PENDING')throw new ApiError('conflict','Upload intent is not pending.');
  if (!(await store.hasActiveConsent(intent.propertyId, intent.ownerId, '1.0'))) throw new ApiError('forbidden','Active owner social-marketing consent version 1.0 is required.');
  if(intent.expiresAt.getTime()<=(options.now??(()=>new Date()))().getTime())throw new ApiError('conflict','Upload intent has expired.');
  const object=await options.headObject(intent.objectKey);
  if(!object)throw new ApiError('unprocessable_entity','Generated reel was not found in private storage.');
  if(!Number.isSafeInteger(object.size)||object.size<1||object.size>500*1024*1024)throw new ApiError('unprocessable_entity','Generated reel must be between 1 byte and 500 MiB.');
  if(object.httpMetadata?.contentType!==intent.contentType)throw new ApiError('unprocessable_entity','Generated reel content type does not match its upload intent.');
  const result=await store.complete({uploadId:intent.id,propertyId:intent.propertyId,ownerId:intent.ownerId,objectKey:intent.objectKey,contentType:intent.contentType,byteSize:object.size,expiresAt:intent.expiresAt});
  return c.json({success:true,mediaType:'GENERATED_REEL',mediaId:result.reelId,message:'Generated reel verified and registered privately.'},200);
 };
}
