import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type PropertyContext = Context<{ Variables: { applicationUser: Principal } }>;
type ExistingProperty = {
  id: string; ownerId: string; lifecycleStatus: string; transactionType: string; price: number;
  askingPrice: number | null; leaseTermMonths: number | null; leaseRenewalTerms: string | null;
  landArea: number | null; landAreaUnit: string | null; isVerified: boolean;
};
export interface UpdatePropertyStore {
  findProperty(id: string): Promise<ExistingProperty | null>;
  updateProperty(input: { id: string; data: Record<string, unknown> }): Promise<unknown | null>;
}
const allowed = new Set([
  'title','description','price','transactionType','askingPrice','priceNegotiable','leaseTermMonths','leaseRenewalTerms',
  'landArea','landAreaUnit','siteFrontage','siteFacing','roadAccess','zoning','layoutApprovalDetails','surveyReference',
  'dailyRentEnabled','dailyRent','address','locality','landmark','city','state','country','pincode','latitude','longitude',
  'bedrooms','bathrooms','balconies','floor','totalFloors','area','propertyType','furnishing','parking','petFriendly',
  'securityDeposit','amenityIds','isAvailable',
]);
const categoryFields = ['askingPrice','priceNegotiable','leaseTermMonths','leaseRenewalTerms','landArea','landAreaUnit'];
const limits: Record<string,number> = {title:200,description:10000,address:300,locality:200,landmark:200,city:100,state:100,country:100,pincode:20,landAreaUnit:20,leaseRenewalTerms:2000,siteFacing:30,zoning:500,layoutApprovalDetails:2000,surveyReference:100};
const enums: Record<string,string[]> = {transactionType:['RENT','LEASE','SALE','SITE_RENT','SITE_LEASE','SITE_SALE'],propertyType:['APARTMENT','HOUSE','LAND','VILLA','STUDIO','ROOM','PG'],furnishing:['UNFURNISHED','SEMI_FURNISHED','FULLY_FURNISHED']};
function bad(message:string):never { throw new ApiError('bad_request',message); }
function validatePatch(body:unknown, existing:ExistingProperty, isAdmin:boolean):Record<string,unknown>{
 if(!body||typeof body!=='object'||Array.isArray(body))bad('A JSON object is required.');
 const input=body as Record<string,unknown>;
 for(const key of Object.keys(input))if(!allowed.has(key))bad(`Unknown field: ${key}.`);
 const data:Record<string,unknown>={};
 for(const [key,value] of Object.entries(input)){
  if(key==='amenityIds'){
   if(!Array.isArray(value)||value.length>100||value.some(v=>typeof v!=='string'||!v.trim()))bad('Invalid amenityIds.');
   data.amenities={deleteMany:{},create:(value as string[]).map(amenityId=>({amenity:{connect:{id:amenityId}}}))};continue;
  }
  if(key==='isAvailable'){
   if(typeof value!=='boolean')bad('Invalid isAvailable.');
   if(value===true&&(!isAdmin||!existing.isVerified))throw new ApiError('forbidden','Only an admin can make a verified property available.');
   if(isAdmin)data.isAvailable=value;
   continue;
  }
  if(value===null){bad(`Null is not allowed for ${key}.`);}
  if(typeof value==='string'&&limits[key]!==undefined&&value.length>limits[key])bad(`Invalid ${key}.`);
  if(['price','askingPrice','dailyRent','securityDeposit','area','landArea','siteFrontage','latitude','longitude','bedrooms','bathrooms','balconies','floor','totalFloors','leaseTermMonths'].includes(key)){
   if(typeof value!=='number'||!Number.isFinite(value))bad(`Invalid ${key}.`);
  }
  if(['parking','petFriendly','priceNegotiable','roadAccess','dailyRentEnabled'].includes(key)&&typeof value!=='boolean')bad(`Invalid ${key}.`);
  if(['title','description','address','locality','landmark','city','state','country','pincode','landAreaUnit','leaseRenewalTerms','siteFacing','zoning','layoutApprovalDetails','surveyReference'].includes(key)&&typeof value!=='string')bad(`Invalid ${key}.`);
  if(enums[key]&&!enums[key].includes(String(value)))bad(`Invalid ${key}.`);
  data[key]=value;
 }
 const type=String(data.transactionType??existing.transactionType);
 if(!enums.transactionType.includes(type))bad('Invalid transactionType.');
 const changed=type!==existing.transactionType;
 const effective=(key:string,prior:unknown)=>changed?(data[key]):(data[key]??prior);
 const asking=effective('askingPrice',existing.askingPrice);
 const lease=effective('leaseTermMonths',existing.leaseTermMonths);
 const land=effective('landArea',existing.landArea);
 const landUnit=effective('landAreaUnit',existing.landAreaUnit);
 if((type==='SALE'||type==='SITE_SALE')&&!(Number(asking)>0))bad('A positive askingPrice is required for sale listings.');
 if((type==='LEASE'||type==='SITE_LEASE')&&!(Number(lease)>0))bad('A positive leaseTermMonths value is required for lease listings.');
 if(type.startsWith('SITE_')&&(!(Number(land)>0)||!landUnit))bad('Site listings require positive landArea and landAreaUnit.');
 if(['SITE_RENT','SITE_LEASE'].includes(type)&&!(Number(data.price??existing.price)>0))bad('A positive rent price is required for site rental and lease listings.');
 const has=(...keys:string[])=>keys.some(k=>(changed?data[k]:data[k]??(existing as unknown as Record<string,unknown>)[k])!=null);
 if(['RENT','SITE_RENT'].includes(type)&&has('leaseTermMonths','leaseRenewalTerms','askingPrice'))bad('Rental listings cannot include sale or lease-specific fields.');
 if(type==='RENT'&&has('landArea','landAreaUnit'))bad('House rental listings cannot include site-specific fields.');
 if(type==='SALE'&&has('landArea','landAreaUnit','leaseTermMonths','leaseRenewalTerms'))bad('Sale listings cannot include site-sale or lease-specific fields.');
 if(type==='LEASE'&&has('landArea','landAreaUnit','askingPrice'))bad('House lease listings cannot include sale or site-specific fields.');
 if(type==='SITE_LEASE'&&has('askingPrice'))bad('Site lease listings cannot include sale-specific fields.');
 if(type==='SITE_SALE'&&has('leaseTermMonths','leaseRenewalTerms'))bad('Site-sale listings cannot include lease-specific fields.');
 if(changed){
  const clear:Record<string,string[]>={RENT:categoryFields,SALE:['leaseTermMonths','leaseRenewalTerms','landArea','landAreaUnit'],LEASE:['askingPrice','priceNegotiable','landArea','landAreaUnit'],SITE_RENT:['askingPrice','priceNegotiable','leaseTermMonths','leaseRenewalTerms'],SITE_LEASE:['askingPrice','priceNegotiable'],SITE_SALE:['leaseTermMonths','leaseRenewalTerms']};
  for(const key of clear[type]??[])if(!(key in data))data[key]=['priceNegotiable'].includes(key)?false:null;
 }
 if(!isAdmin){delete data.isAvailable;data.isVerified=false;data.lifecycleStatus='DRAFT';data.isAvailable=false;}
 return data;
}
export function createUpdatePropertyHandler(store:UpdatePropertyStore){
 return async(context:PropertyContext)=>{
  const user=context.get('applicationUser');
  if(!user)throw new ApiError('unauthorized','Authentication required.');
  if(user.role!=='USER'&&user.role!=='OWNER'&&user.role!=='ADMIN')throw new ApiError('forbidden','Insufficient permissions.');
  const id=context.req.param('id');if(!id||id.length>128)bad('A valid property ID is required.');
  const property=await store.findProperty(id);if(!property)throw new ApiError('not_found','Property not found.');
  const isAdmin=user.role==='ADMIN';
  if(property.lifecycleStatus==='ARCHIVED')throw new ApiError('conflict','Archived properties cannot be edited or resubmitted.');
  if(property.ownerId!==user.id&&!isAdmin)throw new ApiError('forbidden','You are not allowed to update this property.');
  const body=await context.req.json().catch(()=>null);
  const data=validatePatch(body,property,isAdmin);
  const updated=await store.updateProperty({id,data});
  if(updated===null)throw new ApiError('conflict','Property was archived before the update could be saved.');
  return context.json({success:true,message:'Property updated successfully.',property:updated});
 };
}
