import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import {createAddFavoriteHandler,createCheckFavoriteHandler,createListFavoritesHandler,createRemoveFavoriteHandler} from './favorites-route';
const user={id:'user-a',role:'USER'};
const property:any={id:'property-a',title:'Approved home',pricePaise:1250000,securityDepositPaise:100000,
 askingPricePaise:null,dailyRentPaise:null,images:[{id:'image-a',objectKey:'private/r2/key',imageUrl:'https://legacy.invalid'}],
 surveyReference:'private-ref',videoUrl:'https://legacy.invalid/video',videoPublicId:'legacy'};
export async function runFavoritesSyntheticTests():Promise<Record<string,boolean>>{
 const saved=new Map<string,{id:string;userId:string;propertyId:string}>();
 let publicLookup:any=null, firstPublicLookup:any=null, listUser='', listMarketplace=false, deleteId='';
 const store:any={
  async findPublicProperty(id:string,marketplace:boolean){publicLookup={id,marketplace};if(!firstPublicLookup)firstPublicLookup={id,marketplace};return id==='property-a'?{id}:null;},
  async findFavorite(userId:string,propertyId:string){const row=saved.get(userId+':'+propertyId);return row?{id:row.id}:null;},
  async createFavorite(userId:string,propertyId:string){const row={id:'favorite-a',userId,propertyId};saved.set(userId+':'+propertyId,row);return row;},
  async listFavorites(userId:string,marketplace:boolean){listUser=userId;listMarketplace=marketplace;return [{id:'favorite-a',userId,propertyId:'property-a',createdAt:'2026-12-07T00:00:00.000Z',property:{...property,owner:{id:'owner-a'}}}];},
  async deleteFavorite(id:string){deleteId=id;},
 };
 const app=new Hono<{Bindings:{PROPERTY_MARKETPLACE_ENABLED?:string};Variables:{applicationUser:typeof user}}>();
 app.onError(apiErrorHandler);
 app.use('*',async(c,n)=>{c.set('applicationUser',user);await n();});
 app.post('/favorites/:propertyId',createAddFavoriteHandler(store));
 app.get('/favorites',createListFavoritesHandler(store));
 app.delete('/favorites/:propertyId',createRemoveFavoriteHandler(store));
 app.get('/favorites/check/:propertyId',createCheckFavoriteHandler(store));
 const add=await app.request('/favorites/property-a',{method:'POST'});
 const addBody:any=await add.json();
 const duplicate=await app.request('/favorites/property-a',{method:'POST'});
 const missing=await app.request('/favorites/not-public',{method:'POST'});
 const list=await app.request('/favorites',{headers:{'x-test':'1'}});
 const listBody:any=await list.json();
 const check=await app.request('/favorites/check/property-a');
 const checkBody:any=await check.json();
 const remove=await app.request('/favorites/property-a',{method:'DELETE'});
 return {
  addReturnsCanonicalUserFavorite:add.status===200&&addBody.favorite.userId==='user-a'&&firstPublicLookup.id==='property-a',
  duplicateIsRejected:duplicate.status===400,
  privateOrUnavailableListingIsHidden:missing.status===404,
  listIsTenantScopedAndSafe:list.status===200&&listUser==='user-a'&&listBody.total===1&&listBody.favorites[0].property.price===12500&&
   !('surveyReference'in listBody.favorites[0].property)&&!('videoUrl'in listBody.favorites[0].property)&&
   !('objectKey'in listBody.favorites[0].property.images[0])&&!('imageUrl'in listBody.favorites[0].property.images[0]),
  checkReflectsFavorite:checkBody.isFavorite===true,
  removeDeletesOnlyResolvedFavorite:remove.status===200&&deleteId==='favorite-a',
 };
}
