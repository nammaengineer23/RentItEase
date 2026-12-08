import type {Context} from 'hono';
import {ApiError} from '../http/api-error';
import {serializePublicProperty,type PublicPropertyRow} from '../properties/public-property-list-route';
type Principal={id:string;role:string};
type RouteContext=Context<{Variables:{applicationUser:Principal}}>;
type FavoriteRow=Record<string,unknown>&{id:string;createdAt:Date|string;property:PublicPropertyRow&{owner?:{id:string};images?:Array<Record<string,unknown>>}};
export interface FavoritesStore{
 findPublicProperty(propertyId:string,marketplaceEnabled:boolean):Promise<{id:string}|null>;
 findFavorite(userId:string,propertyId:string):Promise<{id:string}|null>;
 createFavorite(userId:string,propertyId:string):Promise<Record<string,unknown>>;
 listFavorites(userId:string,marketplaceEnabled:boolean):Promise<FavoriteRow[]>;
 deleteFavorite(favoriteId:string):Promise<void>;
}
function principal(context:RouteContext):Principal{
 const user=context.get('applicationUser');
 if(!user?.id)throw new ApiError('unauthorized','Authentication required.');
 return user;
}
function propertyId(context:RouteContext):string{
 const id=context.req.param('propertyId');
 if(!id||id.length>128)throw new ApiError('bad_request','A valid property ID is required.');
 return id;
}
export function createAddFavoriteHandler(store:FavoritesStore){
 return async(context:RouteContext)=>{
  const user=principal(context),id=propertyId(context);
  const marketplace=context.env?.PROPERTY_MARKETPLACE_ENABLED==='true';
  if(!await store.findPublicProperty(id,marketplace))throw new ApiError('not_found','Property not found.');
  if(await store.findFavorite(user.id,id))throw new ApiError('bad_request','Property already added to favorites.');
  const favorite=await store.createFavorite(user.id,id);
  return context.json({success:true,message:'Property added to favorites.',favorite});
 };
}
export function createListFavoritesHandler(store:FavoritesStore){
 return async(context:RouteContext)=>{
  const user=principal(context);
  const rows=await store.listFavorites(user.id,context.env?.PROPERTY_MARKETPLACE_ENABLED==='true');
  const favorites=rows.map(row=>{
   const {property,...favorite}=row;
   return {...favorite,property:serializePublicProperty(property)};
  });
  return context.json({success:true,total:favorites.length,favorites});
 };
}
export function createRemoveFavoriteHandler(store:FavoritesStore){
 return async(context:RouteContext)=>{
  const user=principal(context),id=propertyId(context);
  const favorite=await store.findFavorite(user.id,id);
  if(!favorite)throw new ApiError('not_found','Favorite not found.');
  await store.deleteFavorite(favorite.id);
  return context.json({success:true,message:'Property removed from favorites.'});
 };
}
export function createCheckFavoriteHandler(store:FavoritesStore){
 return async(context:RouteContext)=>{
  const user=principal(context),id=propertyId(context);
  const favorite=await store.findFavorite(user.id,id);
  return context.json({success:true,isFavorite:!!favorite});
 };
}
