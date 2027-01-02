import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import type { ApplicationJwtVariables } from '../auth/application-jwt-middleware';

type ReviewContext = Context<{ Variables: ApplicationJwtVariables }>;
export interface ReviewRecord {
  id:string; rating:number; comment:string|null; userId:string; propertyId:string;
  createdAt:Date|string; updatedAt:Date|string;
  user?:{id:string;fullName:string};
}
export interface ReviewsStore {
  findProperty(id:string):Promise<{id:string;ownerId:string}|null>;
  hasCompletedVisit(propertyId:string,userId:string):Promise<boolean>;
  findByUserAndProperty(propertyId:string,userId:string):Promise<ReviewRecord|null>;
  countRecentByUser(userId:string,since:Date):Promise<number>;
  create(input:{propertyId:string;userId:string;rating:number;comment:string|null}):Promise<ReviewRecord>;
  update(id:string,input:{rating?:number;comment?:string|null}):Promise<ReviewRecord>;
  findReview(id:string):Promise<ReviewRecord|null>;
  delete(id:string):Promise<void>;
  list(propertyId:string,skip:number,take:number):Promise<ReviewRecord[]>;
  count(propertyId:string):Promise<number>;
  average(propertyId:string):Promise<number|null>;
  distribution(propertyId:string):Promise<Array<{rating:number;count:number}>>;
}
function requireUser(c:ReviewContext):string {
 const user=c.get('applicationUser'); if(!user?.id)throw new ApiError('unauthorized','Authentication required.'); return user.id;
}
function validateReviewBody(value:unknown,partial:boolean):{rating?:number;comment?:string|null} {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new ApiError('bad_request','A valid request body is required.');
 const b=value as Record<string,unknown>, allowed=['rating','comment'];
 if(Object.keys(b).some(k=>!allowed.includes(k)))throw new ApiError('bad_request','Unknown review fields are not allowed.');
 const out:{rating?:number;comment?:string|null}={};
 if(b.rating!==undefined){if(!Number.isInteger(b.rating)||Number(b.rating)<1||Number(b.rating)>5)throw new ApiError('bad_request','Rating must be an integer from 1 to 5.');out.rating=b.rating as number;}
 else if(!partial)out.rating=5;
 if(b.comment!==undefined){if(b.comment!==null&&(typeof b.comment!=='string'||b.comment.length>2000))throw new ApiError('bad_request','Comment must be a string of at most 2000 characters.');out.comment=b.comment as string|null;}
 else if(!partial)out.comment=null;
 if(partial&&!Object.keys(out).length)throw new ApiError('bad_request','At least one review field must be supplied.');
 return out;
}
async function readBody(c:ReviewContext){try{return await c.req.json();}catch{throw new ApiError('bad_request','A valid JSON body is required.');}}
export function createReviewHandler(store:ReviewsStore){
 return async(c:ReviewContext)=>{
  const userId=requireUser(c),propertyId=c.req.param('propertyId');
  if(!propertyId||propertyId.length>128)throw new ApiError('not_found','Property not found.');
  const property=await store.findProperty(propertyId);if(!property)throw new ApiError('not_found','Property not found.');
  if(property.ownerId===userId)throw new ApiError('bad_request','You cannot review your own property.');
  if(!await store.hasCompletedVisit(propertyId,userId))throw new ApiError('bad_request','You can review a property only after a completed visit or rental.');
  const input=validateReviewBody(await readBody(c),false);
  const existing=await store.findByUserAndProperty(propertyId,userId);
  if(existing){const review=await store.update(existing.id,input);return c.json({success:true,message:'Review updated successfully.',review});}
  if(await store.countRecentByUser(userId,new Date(Date.now()-24*60*60*1000))>=10)throw new ApiError('bad_request','Daily review creation limit reached. Please try again later.');
  try{const review=await store.create({propertyId,userId,rating:input.rating??5,comment:input.comment??null});return c.json({success:true,message:'Review added successfully.',review},201);}
  catch(error){if((error as {code?:string})?.code==='P2002')throw new ApiError('conflict','A review for this property already exists. Refresh and update it.');throw error;}
 };
}
export function createListReviewsHandler(store:ReviewsStore){
 return async(c:ReviewContext)=>{
  const propertyId=c.req.param('propertyId');if(!propertyId||propertyId.length>128)throw new ApiError('bad_request','A valid propertyId is required.');
  const pageRaw=c.req.query('page'),limitRaw=c.req.query('limit');
  const page=pageRaw===undefined?1:Number(pageRaw),limit=limitRaw===undefined?20:Number(limitRaw);
  if(!Number.isInteger(page)||page<1||!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError('bad_request','Page must be positive and limit must be between 1 and 100.');
  const [reviews,total,average]=await Promise.all([store.list(propertyId,(page-1)*limit,limit),store.count(propertyId),store.average(propertyId)]);
  return c.json({success:true,total,averageRating:Number((average??0).toFixed(1)),data:reviews,pagination:{page,limit,totalPages:Math.ceil(total/limit)}});
 };
}
export function createReviewStatsHandler(store:ReviewsStore){
 return async(c:ReviewContext)=>{
  const propertyId=c.req.param('propertyId');if(!propertyId||propertyId.length>128)throw new ApiError('bad_request','A valid propertyId is required.');
  const [total,average,groups]=await Promise.all([store.count(propertyId),store.average(propertyId),store.distribution(propertyId)]);
  const ratings:Record<number,number>={5:0,4:0,3:0,2:0,1:0};for(const group of groups)if(group.rating in ratings)ratings[group.rating]=group.count;
  return c.json({success:true,averageRating:Number((average??0).toFixed(1)),totalReviews:total,ratings});
 };
}
export function createUpdateReviewHandler(store:ReviewsStore){
 return async(c:ReviewContext)=>{
  const userId=requireUser(c),id=c.req.param('reviewId');const review=await store.findReview(id);
  if(!review)throw new ApiError('not_found','Review not found.');
  if(review.userId!==userId)throw new ApiError('bad_request','You can update only your own review.');
  const updated=await store.update(id,validateReviewBody(await readBody(c),true));
  return c.json({success:true,message:'Review updated successfully.',review:updated});
 };
}
export function createDeleteReviewHandler(store:ReviewsStore){
 return async(c:ReviewContext)=>{
  const userId=requireUser(c),id=c.req.param('reviewId');const review=await store.findReview(id);
  if(!review)throw new ApiError('not_found','Review not found.');
  if(review.userId!==userId)throw new ApiError('bad_request','You can delete only your own review.');
  await store.delete(id);return c.json({success:true,message:'Review deleted successfully.'});
 };
}
