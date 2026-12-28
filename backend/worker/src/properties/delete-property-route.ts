import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
type Principal={id:string;role:string};
type RouteContext=Context<{Variables:{applicationUser:Principal}}>;
type PropertyOwner={id:string;ownerId:string};
export interface DeletePropertyStore{
 findProperty(id:string):Promise<PropertyOwner|null>;
 archiveProperty(id:string):Promise<void>;
}
export function createDeletePropertyHandler(store:DeletePropertyStore){
 return async(context:RouteContext)=>{
  const user=context.get('applicationUser');
  if(!user?.id)throw new ApiError('unauthorized','Authentication required.');
  const id=context.req.param('id');
  if(!id||id.length>128)throw new ApiError('bad_request','A valid property ID is required.');
  const property=await store.findProperty(id);
  if(!property)throw new ApiError('not_found','Property not found.');
  if(property.ownerId!==user.id&&user.role!=='ADMIN')throw new ApiError('forbidden','You are not allowed to delete this property.');
  await store.archiveProperty(id);
  return context.json({success:true,message:'Property archived successfully.'});
 };
}
