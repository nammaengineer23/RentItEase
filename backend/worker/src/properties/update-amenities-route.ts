import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
type Principal={id:string;role:string};
type RouteContext=Context<{Variables:{applicationUser:Principal}}>;
export interface UpdateAmenitiesStore{
 findProperty(id:string):Promise<{id:string;ownerId:string}|null>;
 replaceAmenities(propertyId:string,amenityIds:string[]):Promise<unknown>;
}
export function createUpdateAmenitiesHandler(store:UpdateAmenitiesStore){
 return async(context:RouteContext)=>{
  const user=context.get('applicationUser');
  if(!user?.id)throw new ApiError('unauthorized','Authentication required.');
  const id=context.req.param('id');
  if(!id||id.length>128)throw new ApiError('bad_request','A valid property ID is required.');
  const property=await store.findProperty(id);
  if(!property)throw new ApiError('not_found','Property not found.');
  if(property.ownerId!==user.id)throw new ApiError('forbidden','You are not allowed to update this property.');
  const body=await context.req.json().catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('bad_request','A JSON object is required.');
  const input=body as Record<string,unknown>;
  if(Object.keys(input).length!==1||!Array.isArray(input.amenityIds)||input.amenityIds.length===0||
   input.amenityIds.some(v=>typeof v!=='string'||!v.trim()))throw new ApiError('bad_request','amenityIds must be a non-empty array of strings.');
  const ids=[...new Set(input.amenityIds as string[])];
  const updated=await store.replaceAmenities(id,ids);
  return context.json(updated);
 };
}
