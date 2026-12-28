import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
export interface PropertyViewStore {
 findPublic(id: string): Promise<{id:string;ownerId:string;viewCount:number}|null>;
 incrementView(id: string): Promise<number>;
}
export function createRecordPropertyViewHandler(store: PropertyViewStore) {
 return async (context: Context) => {
  const user=context.get('applicationUser') as {id:string;role:string}|undefined;
  if(!user) throw new ApiError('unauthorized','Authentication required.');
  const id=context.req.param('id');
  const property=await store.findPublic(id);
  if(!property) throw new ApiError('not_found','Property not found.');
  if(user.role!=='USER'||property.ownerId===user.id) return context.json({views:property.viewCount,counted:false});
  const views=await store.incrementView(id);
  return context.json({views,counted:true});
 };
}
