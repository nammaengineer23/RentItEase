import type {Context} from 'hono';
import {ApiError} from '../http/api-error';
import {serializePublicProperty,type PublicPropertyRow} from './public-property-list-route';
export interface PublicPropertyDetailStore {
 findPublishedById(id:string):Promise<PublicPropertyRow|null>;
}
export function createPublicPropertyDetailHandler(store:PublicPropertyDetailStore){
 return async(context:Context)=>{
  const id=context.req.param('id');
  if(!id||id.length>128)throw new ApiError('not_found','Property not found.');
  const property=await store.findPublishedById(id);
  if(!property)throw new ApiError('not_found','Property not found.');
  const safe=serializePublicProperty(property);
  return context.json({success:true,property:{
   ...safe,
   views:typeof property.viewCount==='number'?property.viewCount:0,
   totalViews:typeof property.viewCount==='number'?property.viewCount:0,
  }});
 };
}
