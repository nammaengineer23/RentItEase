import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
type Principal={id:string;role:string};
type RouteContext=Context<{Variables:{applicationUser:Principal}}>;
type OwnedProperty=Record<string,unknown>&{reviews?:Array<{rating:number}>;images?:Array<Record<string,unknown>>};
export interface MyPropertiesStore{listByOwner(ownerId:string):Promise<OwnedProperty[]>}
export function createMyPropertiesHandler(store:MyPropertiesStore){
 return async(context:RouteContext)=>{
  const user=context.get('applicationUser');
  if(!user?.id)throw new ApiError('unauthorized','Authentication required.');
  const properties=await store.listByOwner(user.id);
  const data=properties.map((property)=>{
   const reviews=Array.isArray(property.reviews)?property.reviews:[];
   const averageRating=reviews.length?Number((reviews.reduce((sum,r)=>sum+Number(r.rating||0),0)/reviews.length).toFixed(1)):0;
   const images=Array.isArray(property.images)?property.images.map((image)=>{
    const {imageUrl: _imageUrl,publicId: _publicId,...safe}=image;
    return safe;
   }):[];
   const {surveyReference: _surveyReference,videoPublicId: _videoPublicId,videoUrl: _videoUrl,...safeProperty}=property;
   return {...safeProperty,images,averageRating,totalReviews:reviews.length};
  });
  return context.json({success:true,total:data.length,data});
 };
}
