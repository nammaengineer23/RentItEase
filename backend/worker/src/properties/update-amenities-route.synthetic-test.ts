import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createUpdateAmenitiesHandler } from './update-amenities-route';
export async function runUpdateAmenitiesSyntheticTests():Promise<Record<string,boolean>>{
 let role='OWNER',principal='owner-1',saved:string[]=[];
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();app.onError(apiErrorHandler);
 app.post('/properties/:id/amenities',async(c,next)=>{c.set('applicationUser',{id:principal,role});await next();},createUpdateAmenitiesHandler({
  findProperty:async()=>({id:'p1',ownerId:'owner-1'}),
  replaceAmenities:async(_id,ids)=>{saved=ids;return {id:'p1',amenities:ids.map(id=>({amenity:{id}}))};},
 }));
 const own=await app.request('/properties/p1/amenities',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amenityIds:['wifi','wifi','parking']})});
 const ownerReplace=own.status===200&&saved.length===2&&saved[0]==='wifi';
 role='ADMIN';principal='admin-1';const admin=await app.request('/properties/p1/amenities',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amenityIds:['wifi']})});
 const adminMustBeOwner=admin.status===403;
 role='OWNER';principal='owner-1';const empty=await app.request('/properties/p1/amenities',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amenityIds:[]})});
 const emptyRejected=empty.status===400;
 const extra=await app.request('/properties/p1/amenities',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amenityIds:['wifi'],extra:true})});
 const unknownRejected=extra.status===400;
 return {ownerReplace,adminMustBeOwner,emptyRejected,unknownRejected};
}
