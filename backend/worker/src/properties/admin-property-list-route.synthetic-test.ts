import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import {createAdminPropertyListHandler} from './admin-property-list-route';
export async function runAdminPropertyListSyntheticTests():Promise<Record<string,boolean>>{
 const store={async listProperties(){return [{id:'p-1',title:'Pending house',city:'Bengaluru',locality:'HSR',price:25000,owner:{id:'u-1',fullName:'Owner',email:'owner@example.invalid'},isVerified:false,isAvailable:false,lifecycleStatus:'SUBMITTED',totalFavorites:0,totalVisits:0,totalReviews:0,primaryImage:null,createdAt:new Date('2026-12-01T00:00:00Z')}];}};
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.get('/admin/properties',async(c,next)=>{c.set('applicationUser',{id:'admin-1',role:'ADMIN'});await next();},createAdminPropertyListHandler(store));
 app.get('/nonadmin/properties',async(c,next)=>{c.set('applicationUser',{id:'user-1',role:'USER'});await next();},createAdminPropertyListHandler(store));
 const response=await app.request('/admin/properties');const rows=await response.json() as Array<{lifecycleStatus:string;isVerified:boolean;isAvailable:boolean}>;
 const pendingVisible=response.status===200&&rows.length===1&&rows[0].lifecycleStatus==='SUBMITTED'&&!rows[0].isVerified&&!rows[0].isAvailable;
 const denied=await app.request('/nonadmin/properties');
 return {adminCanReviewSubmittedListings:pendingVisible,nonAdminCannotListAdminProperties:denied.status===403};
}
