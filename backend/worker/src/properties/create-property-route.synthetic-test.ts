import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createPropertyDraftHandler } from './create-property-route';

const base={
 title:'Rental home',description:'A well maintained property',price:25000,address:'12 Main Road',
 city:'Bengaluru',state:'Karnataka',country:'India',pincode:'560102',bedrooms:2,bathrooms:2,
 area:1200,propertyType:'APARTMENT',furnishing:'SEMI_FURNISHED',parking:true,petFriendly:false,securityDeposit:50000,
};
export async function runCreatePropertySyntheticTests():Promise<Record<string,boolean>>{
 let captured:Record<string,unknown>|null=null;
 let role='USER';
 const store={async createDraft(input:Record<string,unknown>){captured=input;return {id:'draft-1',...input};}};
 const app=new Hono<{Variables:{applicationUser:{id:string;role:string}}}>();
 app.onError(apiErrorHandler);
 app.post('/properties',async(c,next)=>{c.set('applicationUser',{id:'canonical-owner',role});await next();},createPropertyDraftHandler(store));
 const create=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(base)});
 const created=await create.json() as {property?:Record<string,unknown>};
 const draftCreated=create.status===201&&created.property?.ownerId==='canonical-owner'&&created.property?.isAvailable===false&&created.property?.isVerified===false&&created.property?.lifecycleStatus==='DRAFT';
 const six=[
  {transactionType:'RENT'},
  {transactionType:'LEASE',leaseTermMonths:12},
  {transactionType:'SALE',askingPrice:5000000},
  {transactionType:'SITE_RENT',landArea:1200,landAreaUnit:'sq_ft'},
  {transactionType:'SITE_LEASE',landArea:1200,landAreaUnit:'sq_ft',leaseTermMonths:24},
  {transactionType:'SITE_SALE',landArea:1200,landAreaUnit:'sq_ft',askingPrice:5000000},
 ];
 let allSixCategoriesAccepted=true;
 for(const variant of six){const response=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base,...variant})});if(response.status!==201)allSixCategoriesAccepted=false;}
 const afterSix=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base,transactionType:'SITE_SALE',landArea:1200,landAreaUnit:'sq_ft',askingPrice:5000000})});
 const saleSiteAccepted=afterSix.status===201;
 const contradictory=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base,transactionType:'RENT',askingPrice:200000})});
 const contradictoryFieldsRejected=contradictory.status===400;
 const badSale=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base,transactionType:'SALE'})});
 const saleRequiresAskingPrice=badSale.status===400;
 const badSite=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base,transactionType:'SITE_RENT'})});
 const siteRequiresLandArea=badSite.status===400;
 const injected=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base,ownerId:'attacker',isVerified:true})});
 const callerCannotSetOwnerOrPublishState=injected.status===400;
 role='ADMIN';
 const admin=await app.request('/properties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(base)});
 const adminRoleRejected=admin.status===403;
 return {draftCreated,allSixCategoriesAccepted,saleSiteAccepted,contradictoryFieldsRejected,saleRequiresAskingPrice,siteRequiresLandArea,callerCannotSetOwnerOrPublishState,adminRoleRejected};
}
