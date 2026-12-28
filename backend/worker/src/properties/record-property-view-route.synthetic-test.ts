import { Hono } from 'hono';
import { createRecordPropertyViewHandler } from './record-property-view-route';
import { apiErrorHandler } from '../http/api-error';
export async function runRecordPropertyViewSyntheticTests() {
 let count=7;
 const store={findPublic:async(id:string)=>id==='public'?{id,ownerId:'owner',viewCount:count}:null,incrementView:async()=>++count};
 const app=new Hono();
 app.onError(apiErrorHandler);
 app.use('*',async(c,next)=>{c.set('applicationUser',{id:c.req.header('x-user')??'viewer',role:c.req.header('x-role')??'USER'});await next();});
 app.post('/:id/view',createRecordPropertyViewHandler(store));
 const viewer=await app.request('/public/view',{method:'POST',headers:{'x-user':'viewer'}});
 const viewerBody=await viewer.json() as {views:number;counted:boolean};
 const owner=await app.request('/public/view',{method:'POST',headers:{'x-user':'owner'}});
 const ownerBody=await owner.json() as {views:number;counted:boolean};
 const admin=await app.request('/public/view',{method:'POST',headers:{'x-user':'admin','x-role':'ADMIN'}});
 const adminBody=await admin.json() as {views:number;counted:boolean};
 const missing=await app.request('/missing/view',{method:'POST'});
 return {
  incrementsForRegularViewer:viewerBody.counted&&viewerBody.views===8,
  excludesOwnerViews:!ownerBody.counted&&ownerBody.views===8,
  excludesAdminViews:!adminBody.counted&&adminBody.views===8,
  hidesUnavailableProperty:missing.status===404,
 };
}
