import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createMyPropertiesHandler } from './my-properties-route';
export async function runMyPropertiesSyntheticTests():Promise<Record<string,boolean>>{
 let requestedOwner='';
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.get('/properties/my-properties',async(c,next)=>{c.set('applicationUser',{id:'owner-1',role:'USER'});await next();},createMyPropertiesHandler({
  listByOwner:async(ownerId)=>{requestedOwner=ownerId;return [{id:'p1',ownerId,title:'Private draft',surveyReference:'private-ref',
   images:[{id:'img1',imageUrl:'https://legacy-public.example/img',publicId:'properties/private.jpg',displayOrder:0}],videoUrl:'https://legacy-public.example/video',videoPublicId:'property-videos/private.mp4',
   reviews:[{rating:4},{rating:5}],favorites:[{id:'fav1'}]}];},
 }));
 const response=await app.request('/properties/my-properties');const body=await response.json() as {success:boolean;total:number;data:Array<Record<string,unknown>>};
 const property=body.data?.[0]??{};const image=(property.images as Array<Record<string,unknown>>)?.[0]??{};
 return {
  scopedToCanonicalOwner:requestedOwner==='owner-1',
  returnsOwnedProperties:response.status===200&&body.success===true&&body.total===1&&property.id==='p1',
  computesReviewSummary:property.averageRating===4.5&&property.totalReviews===2,
  stripsPrivateSurveyReference:!('surveyReference'in property),
  withholdsLegacyMediaUrls:!('imageUrl'in image)&&!('publicId'in image)&&!('videoUrl'in property)&&!('videoPublicId'in property),
 };
}
