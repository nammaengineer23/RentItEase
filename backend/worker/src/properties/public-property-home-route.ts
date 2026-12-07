import type {Context} from 'hono';
import {serializePublicProperty,type PublicPropertyRow} from './public-property-list-route';
type HomePropertyRow = PublicPropertyRow & {_count?:{favorites:number};reviews?:Array<{rating:number}>};
export interface PublicPropertyHomeStore {
 featured():Promise<PublicPropertyRow[]>;
 latest():Promise<PublicPropertyRow[]>;
 mostFavorited():Promise<HomePropertyRow[]>;
 topRated():Promise<HomePropertyRow[]>;
 popularLocalities():Promise<Array<Record<string,unknown>>>;
}
export function createPublicPropertyHomeHandler(store:PublicPropertyHomeStore){
 return async(context:Context)=>{
  const [featured,latest,mostFavorited,topRated,popularLocalities]=await Promise.all([
   store.featured(),store.latest(),store.mostFavorited(),store.topRated(),store.popularLocalities(),
  ]);
  const rankedTopRated=topRated.map(row=>{
   const ratings=row.reviews??[];
   const averageRating=ratings.length?Number((ratings.reduce((sum,item)=>sum+item.rating,0)/ratings.length).toFixed(1)):0;
   const {reviews:_reviews,_count:_count,...safeRow}=row;
   return {...serializePublicProperty(safeRow),averageRating,totalReviews:ratings.length};
  }).sort((a,b)=>Number(b.averageRating)-Number(a.averageRating));
  const rankedMostFavorited=mostFavorited.map(row=>{
   const favorites=row._count?.favorites??0;
   const {_count:_count,reviews:_reviews,...safeRow}=row;
   return {...serializePublicProperty(safeRow),favorites};
  });
  return context.json({success:true,featured:featured.map(serializePublicProperty),latest:latest.map(serializePublicProperty),
   mostFavorited:rankedMostFavorited,topRated:rankedTopRated,popularLocalities});
 };
}
