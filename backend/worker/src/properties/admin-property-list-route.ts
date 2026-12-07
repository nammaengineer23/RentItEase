import type {Context} from 'hono';
import {ApiError} from '../http/api-error';
type AdminContext=Context<{Variables:{applicationUser:{id:string;role:string}}}>;
export interface AdminPropertyListStore {
 listProperties():Promise<Array<{id:string;title:string;city:string;locality:string|null;price:unknown;owner:{id:string;fullName:string;email:string};isVerified:boolean;isAvailable:boolean;lifecycleStatus:string;totalFavorites:number;totalVisits:number;totalReviews:number;primaryImage:string|null;createdAt:Date}>>;
}
export function createAdminPropertyListHandler(store:AdminPropertyListStore){
 return async(context:AdminContext)=>{
  const admin=context.get('applicationUser');
  if(!admin||admin.role!=='ADMIN')throw new ApiError('forbidden','Insufficient permissions.');
  return context.json(await store.listProperties());
 };
}
