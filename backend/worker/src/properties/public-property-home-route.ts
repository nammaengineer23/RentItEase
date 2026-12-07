import type {Context} from 'hono';
import {serializePublicProperty,type PublicPropertyRow} from './public-property-list-route';
export interface PublicPropertyHomeStore {
 featured():Promise<PublicPropertyRow[]>;
 latest():Promise<PublicPropertyRow[]>;
 popularLocalities():Promise<Array<Record<string,unknown>>>;
}
export function createPublicPropertyHomeHandler(store:PublicPropertyHomeStore){
 return async(context:Context)=>{
  const [featured,latest,popularLocalities]=await Promise.all([
   store.featured(),store.latest(),store.popularLocalities(),
  ]);
  return context.json({success:true,featured:featured.map(serializePublicProperty),
   latest:latest.map(serializePublicProperty),popularLocalities});
 };
}
