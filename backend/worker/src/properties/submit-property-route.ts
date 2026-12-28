import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal={id:string;role:string};
type PropertyContext=Context<{Variables:{applicationUser:Principal}}>;
export const PROPERTY_TERMS_VERSION='1.0';
export interface SubmitPropertyStore {
 findProperty(id:string):Promise<{id:string;ownerId:string;lifecycleStatus:string;title:string;transactionType:string}|null>;
 countImages(propertyId:string):Promise<number>;
 submitDraft(input:{propertyId:string;ownerId:string;termsVersion:string;submittedAt:Date}):Promise<unknown>;
}
export function createSubmitPropertyHandler(store:SubmitPropertyStore,clock:()=>Date=()=>new Date()){
 return async(context:PropertyContext)=>{
  const user=context.get('applicationUser');
  if(!user)throw new ApiError('unauthorized','Authentication required.');
  if(user.role!=='USER'&&user.role!=='OWNER')throw new ApiError('forbidden','Only tenant or owner accounts can submit a property.');
  const id=context.req.param('id');
  if(!id||id.length>128)throw new ApiError('bad_request','A valid property ID is required.');
  const body=await context.req.json().catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body as object).some(k=>k!=='accepted')||(body as {accepted?:unknown}).accepted!==true)
   throw new ApiError('bad_request','You must accept the Terms & Conditions before submitting.');
  const property=await store.findProperty(id);
  if(!property)throw new ApiError('not_found','Property not found.');
  if(property.ownerId!==user.id)throw new ApiError('forbidden','You are not allowed to submit this property.');
  if(property.lifecycleStatus!=='DRAFT')throw new ApiError('forbidden','Only draft properties can be submitted.');
  const imageCount=await store.countImages(id);
  if(imageCount<1)throw new ApiError('bad_request','Upload at least one property photo before submitting.');
  const updated=await store.submitDraft({propertyId:id,ownerId:user.id,termsVersion:PROPERTY_TERMS_VERSION,submittedAt:clock()});
  return context.json({success:true,message:'Property submitted successfully.',property:updated});
 };
}
