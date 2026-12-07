import { Hono } from 'hono';
import { createNearbyPropertiesHandler } from './nearby-properties-route';
import { apiErrorHandler } from '../http/api-error';
export async function runNearbyPropertiesSyntheticTests() {
 const app = new Hono();
 app.onError(apiErrorHandler);
 app.get('/nearby', createNearbyPropertiesHandler({ listCandidates: async () => [
  { id:'near', title:'Near', description:'', pricePaise:100000n, securityDepositPaise:0n, latitudeMicrodegrees:12911600, longitudeMicrodegrees:77647400, reviews:[{rating:4},{rating:5}] },
  { id:'far', title:'Far', description:'', pricePaise:100000n, securityDepositPaise:0n, latitudeMicrodegrees:20000000, longitudeMicrodegrees:80000000, reviews:[] },
 ] }));
 const ok=await app.request('/nearby?latitude=12.9116&longitude=77.6474&radius=5');
 const body=await ok.json() as {data:Array<{id:string;distance:number;averageRating:number;totalReviews:number}>;total:number};
 const invalid=await app.request('/nearby?latitude=91&longitude=77');
 return {
  returnsNearbyOnly: body.total===1 && body.data[0]?.id==='near',
  calculatesReviewSummary: body.data[0]?.averageRating===4.5 && body.data[0]?.totalReviews===2,
  rejectsInvalidCoordinates: invalid.status===400,
  doesNotExposeCoordinates: !('latitudeMicrodegrees' in (body.data[0]??{})),
 };
}
