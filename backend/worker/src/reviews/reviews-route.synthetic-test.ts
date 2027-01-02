import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import type {ApplicationJwtVariables} from '../auth/application-jwt-middleware';
import {createDeleteReviewHandler,createListReviewsHandler,createReviewHandler,createReviewStatsHandler,createUpdateReviewHandler,type ReviewRecord,type ReviewsStore} from './reviews-route';
const tenant={id:'tenant-1',fullName:'Tenant',role:'USER' as const},owner={id:'owner-1',fullName:'Owner',role:'OWNER' as const},outsider={id:'other-1',fullName:'Other',role:'USER' as const};
const base:ReviewRecord={id:'review-1',rating:5,comment:'Good',userId:tenant.id,propertyId:'property-1',createdAt:'2026-01-01',updatedAt:'2026-01-01',user:{id:tenant.id,fullName:tenant.fullName}};
export async function runReviewsSyntheticTests():Promise<Record<string,boolean>>{
 let stage='initialization';
 try {
 let rows:ReviewRecord[]=[{...base}],completed=true,recent=0;
 const store:ReviewsStore={
  async findProperty(id){if(stage.startsWith('new-review'))stage='new-review: findProperty';return id==='property-1'?{id,ownerId:owner.id}:null;},
  async hasCompletedVisit(){if(stage.startsWith('new-review'))stage='new-review: completed-visit lookup';return completed;},
  async findByUserAndProperty(pid,uid){if(stage.startsWith('new-review'))stage='new-review: existing-review lookup';return rows.find(r=>r.propertyId===pid&&r.userId===uid)??null;},
  async countRecentByUser(){if(stage.startsWith('new-review'))stage='new-review: recent-review count';return recent;},
  async create(input){const row={...base,...input,id:'review-'+(rows.length+1),user:{id:input.userId,fullName:'Tenant'}};rows.push(row);return row;},
  async update(id,input){const row=rows.find(r=>r.id===id)!;Object.assign(row,input);return row;},
  async findReview(id){return rows.find(r=>r.id===id)??null;},
  async delete(id){rows=rows.filter(r=>r.id!==id);},
  async list(pid,skip,take){return rows.filter(r=>r.propertyId===pid).slice(skip,skip+take);},
  async count(pid){return rows.filter(r=>r.propertyId===pid).length;},
  async average(pid){const found=rows.filter(r=>r.propertyId===pid);return found.length?found.reduce((n,r)=>n+r.rating,0)/found.length:null;},
  async distribution(pid){return [1,2,3,4,5].map(rating=>({rating,count:rows.filter(r=>r.propertyId===pid&&r.rating===rating).length}));},
 };
 const app=new Hono<{Variables:ApplicationJwtVariables}>();app.onError(apiErrorHandler);
 app.use('*',async(c,n)=>{const k=c.req.header('x-user');c.set('applicationUser',k==='owner'?owner:k==='other'?outsider:tenant);await n();});
 app.post('/reviews/:propertyId',createReviewHandler(store));app.get('/reviews/:propertyId',createListReviewsHandler(store));app.get('/reviews/:propertyId/stats',createReviewStatsHandler(store));app.patch('/reviews/:reviewId',createUpdateReviewHandler(store));app.delete('/reviews/:reviewId',createDeleteReviewHandler(store));
 stage='self-review guard';
 const self=await app.request('/reviews/property-1',{method:'POST',headers:{'content-type':'application/json','x-user':'owner'},body:'{"rating":5}'});
 stage='completed-visit guard';
 completed=false;const noVisit=await app.request('/reviews/property-1',{method:'POST',headers:{'content-type':'application/json'},body:'{"rating":5}'});completed=true;
 stage='existing-review update';
 const updateExisting=await app.request('/reviews/property-1',{method:'POST',headers:{'content-type':'application/json'},body:'{"rating":4}'});
 const existingReviewUpdated=updateExisting.status===200&&rows[0]?.rating===4&&rows[0]?.comment==='Good';
 stage='public list and stats';
 const list=await app.request('/reviews/property-1?page=1&limit=20'),stats=await app.request('/reviews/property-1/stats');
 stage='rating validation';
 const badRating=await app.request('/reviews/property-1',{method:'POST',headers:{'content-type':'application/json'},body:'{"rating":6}'});
 stage='review ownership and update';
 const forbidden=await app.request('/reviews/review-1',{method:'PATCH',headers:{'content-type':'application/json','x-user':'other'},body:'{"rating":2}'});
 const ownUpdate=await app.request('/reviews/review-1',{method:'PATCH',headers:{'content-type':'application/json'},body:'{"rating":3}'});
 stage='pagination bounds';
 const badPage=await app.request('/reviews/property-1?limit=101');
 stage='delete ownership';
 const deleteForbidden=await app.request('/reviews/review-1',{method:'DELETE',headers:{'x-user':'other'}});
 const ownDelete=await app.request('/reviews/review-1',{method:'DELETE'});
 stage='new-review: request start';
 recent=10;const rateLimited=await app.request('/reviews/property-1',{method:'POST',headers:{'content-type':'application/json'},body:'{"rating":5}'});stage='new-review: response received';
 return {selfReviewRejected:self.status===400,completedVisitRequired:noVisit.status===400,existingReviewUpdated,publicPagination:list.status===200&&((await list.json()) as any).pagination.totalPages===1,publicStatsIncludeDistribution:stats.status===200&&((await stats.json()) as any).ratings[5]===0,ratingsValidated:badRating.status===400,onlyAuthorCanUpdate:forbidden.status===400&&ownUpdate.status===200,paginationBounded:badPage.status===400,onlyAuthorCanDelete:deleteForbidden.status===400&&ownDelete.status===200,newReviewRateLimited:rateLimited.status===400};
 } catch (error) {
  throw new Error(`Reviews synthetic stage '${stage}': ${error instanceof Error ? error.message : String(error)}`);
 }
}
