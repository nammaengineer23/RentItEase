import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type PropertyInput = Record<string, unknown>;
type PropertyCreateRecord = {
  id: string; title: string; description: string; price: number; transactionType: string;
  askingPrice?: number|null; priceNegotiable?: boolean; leaseTermMonths?: number|null;
  leaseRenewalTerms?: string|null; landArea?: number|null; landAreaUnit?: string|null;
  siteFrontage?: number|null; siteFacing?: string|null; roadAccess?: boolean|null;
  zoning?: string|null; layoutApprovalDetails?: string|null; surveyReference?: string|null;
  dailyRentEnabled?: boolean; dailyRent?: number|null; address: string; city: string;
  state: string; country: string; pincode: string; bedrooms: number; bathrooms: number;
  balconies?: number; floor?: number; totalFloors?: number; area: number;
  propertyType: string; furnishing: string; parking: boolean; petFriendly: boolean;
  securityDeposit: number; landmark?: string|null; latitude?: number|null;
  locality?: string|null; longitude?: number|null; ownerId: string; isAvailable: false;
  isVerified: false; lifecycleStatus: 'DRAFT'; amenityIds: string[];
};
export interface CreatePropertyStore {
  createDraft(input: PropertyCreateRecord): Promise<unknown>;
}
type PropertyContext = Context<{ Variables: { applicationUser: Principal } }>;

const allowed = new Set([
 'title','description','price','transactionType','askingPrice','priceNegotiable','leaseTermMonths','leaseRenewalTerms',
 'landArea','landAreaUnit','siteFrontage','siteFacing','roadAccess','zoning','layoutApprovalDetails','surveyReference',
 'dailyRentEnabled','dailyRent','address','locality','landmark','city','state','country','pincode','latitude','longitude',
 'bedrooms','bathrooms','balconies','floor','totalFloors','area','propertyType','furnishing','parking','petFriendly',
 'securityDeposit','amenityIds',
]);
const enums: Record<string,string[]> = {
 transactionType:['RENT','LEASE','SALE','SITE_RENT','SITE_LEASE','SITE_SALE'],
 propertyType:['APARTMENT','HOUSE','LAND','VILLA','STUDIO','ROOM','PG'],
 furnishing:['UNFURNISHED','SEMI_FURNISHED','FULLY_FURNISHED'],
};
const limits: Record<string,number> = {
 title:200,description:10000,address:300,locality:200,landmark:200,city:100,state:100,country:100,
 pincode:20,landAreaUnit:20,leaseRenewalTerms:2000,siteFacing:30,zoning:500,
 layoutApprovalDetails:2000,surveyReference:100,
};
function fail(message:string):never { throw new ApiError('bad_request',message); }
function numberField(input:PropertyInput,key:string,required:boolean,min=-Infinity,max=Infinity,positive=false):number|undefined {
 const v=input[key];
 if(v===undefined||v===null){if(required)fail(`${key} is required.`);return undefined;}
 if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(positive&&v<=0))fail(`Invalid ${key}.`);
 return v;
}
function stringField(input:PropertyInput,key:string,required:boolean):string|undefined {
 const v=input[key];
 if(v===undefined||v===null){if(required)fail(`${key} is required.`);return undefined;}
 if(typeof v!=='string'||(limits[key]!==undefined&&v.length>limits[key]))fail(`Invalid ${key}.`);
 return v;
}
function boolField(input:PropertyInput,key:string,required:boolean):boolean|undefined {
 const v=input[key];if(v===undefined||v===null){if(required)fail(`${key} is required.`);return undefined;}
 if(typeof v!=='boolean')fail(`Invalid ${key}.`);return v;
}
export function validatePropertyDraft(body:unknown,ownerId:string):PropertyCreateRecord {
 if(!body||typeof body!=='object'||Array.isArray(body))fail('A JSON object is required.');
 const input=body as PropertyInput;
 for(const key of Object.keys(input))if(!allowed.has(key))fail(`Unknown field: ${key}.`);
 const transactionType=(input.transactionType??'RENT') as string;
 const propertyType=stringField(input,'propertyType',true)!;
 const furnishing=stringField(input,'furnishing',true)!;
 if(!enums.transactionType.includes(transactionType))fail('Invalid transactionType.');
 if(!enums.propertyType.includes(propertyType))fail('Invalid propertyType.');
 if(!enums.furnishing.includes(furnishing))fail('Invalid furnishing.');
 const has=(...keys:string[])=>keys.some(k=>input[k]!==undefined&&input[k]!==null);
 const site=transactionType.startsWith('SITE_');
 const lease=transactionType==='LEASE'||transactionType==='SITE_LEASE';
 const sale=transactionType==='SALE'||transactionType==='SITE_SALE';
 const rent=transactionType==='SITE_RENT'||transactionType==='SITE_LEASE';
 if(sale&&!numberField(input,'askingPrice',true,0,Infinity,true))fail('A positive askingPrice is required for sale listings.');
 if(lease&&!numberField(input,'leaseTermMonths',true,0,600,true))fail('A positive leaseTermMonths value is required for lease listings.');
 if((transactionType==='RENT'||transactionType==='SITE_RENT')&&(has('leaseTermMonths','leaseRenewalTerms','askingPrice')))fail('Rental listings cannot include sale or lease-specific fields.');
 if(transactionType==='RENT'&&has('landArea','landAreaUnit'))fail('House rental listings cannot include site-specific fields.');
 if(transactionType==='SALE'&&has('landArea','landAreaUnit','leaseTermMonths','leaseRenewalTerms'))fail('Sale listings cannot include site-sale or lease-specific fields.');
 if(transactionType==='LEASE'&&has('landArea','landAreaUnit','askingPrice'))fail('House lease listings cannot include sale or site-specific fields.');
 if(transactionType==='SITE_LEASE'&&has('askingPrice'))fail('Site lease listings cannot include sale-specific fields.');
 if(transactionType==='SITE_SALE'&&has('leaseTermMonths','leaseRenewalTerms'))fail('Site-sale listings cannot include lease-specific fields.');
 if(site&&(!numberField(input,'landArea',true,0,100000000,true)||!stringField(input,'landAreaUnit',true)))fail('Site listings require positive landArea and landAreaUnit.');
 if(rent&&!numberField(input,'price',true,0,Infinity,true))fail('A positive rent price is required for site rental and lease listings.');
 const dailyRentEnabled=boolField(input,'dailyRentEnabled',false)??false;
 if(dailyRentEnabled&&!numberField(input,'dailyRent',true,0,Infinity,true))fail('A positive dailyRent is required when daily rent is enabled.');
 const amenityIds=input.amenityIds??[];
 if(!Array.isArray(amenityIds)||amenityIds.length>100||amenityIds.some(x=>typeof x!=='string'||!x.trim()))fail('Invalid amenityIds.');
 const title=stringField(input,'title',true)!;const description=stringField(input,'description',true)!;
 const address=stringField(input,'address',true)!;const city=stringField(input,'city',true)!;
 const state=stringField(input,'state',true)!;const country=stringField(input,'country',true)!;const pincode=stringField(input,'pincode',true)!;
 const latitude=numberField(input,'latitude',false,-90,90);const longitude=numberField(input,'longitude',false,-180,180);
 return {
  title,description,price:numberField(input,'price',true,0)!,transactionType,
  askingPrice:numberField(input,'askingPrice',false,0)??null,priceNegotiable:boolField(input,'priceNegotiable',false)??false,
  leaseTermMonths:numberField(input,'leaseTermMonths',false,0,600)??null,leaseRenewalTerms:stringField(input,'leaseRenewalTerms',false)??null,
  landArea:numberField(input,'landArea',false,0,100000000)??null,landAreaUnit:stringField(input,'landAreaUnit',false)??null,
  siteFrontage:numberField(input,'siteFrontage',false,0,100000)??null,siteFacing:stringField(input,'siteFacing',false)??null,
  roadAccess:boolField(input,'roadAccess',false)??null,zoning:stringField(input,'zoning',false)??null,
  layoutApprovalDetails:stringField(input,'layoutApprovalDetails',false)??null,surveyReference:stringField(input,'surveyReference',false)??null,
  dailyRentEnabled,dailyRent:numberField(input,'dailyRent',false,0)??null,
  address,locality:stringField(input,'locality',false)??null,landmark:stringField(input,'landmark',false)??null,
  city,state,country,pincode,latitude:latitude??null,longitude:longitude??null,
  bedrooms:numberField(input,'bedrooms',true,0,100)!,bathrooms:numberField(input,'bathrooms',true,0,100)!,
  balconies:numberField(input,'balconies',false,0,100)??0,floor:numberField(input,'floor',false,0,1000)??0,
  totalFloors:numberField(input,'totalFloors',false,0,1000)??0,area:numberField(input,'area',true,0,10000000)!,
  propertyType,furnishing,parking:boolField(input,'parking',true)!,petFriendly:boolField(input,'petFriendly',true)!,
  securityDeposit:numberField(input,'securityDeposit',true,0)!,ownerId,isAvailable:false,isVerified:false,lifecycleStatus:'DRAFT',
  amenityIds:amenityIds as string[],
 };
}
export function createPropertyDraftHandler(store:CreatePropertyStore) {
 return async (context:PropertyContext) => {
  const user=context.get('applicationUser');
  if(!user)throw new ApiError('unauthorized','Authentication required.');
  if(user.role!=='USER'&&user.role!=='OWNER')throw new ApiError('forbidden','Only tenant or owner accounts can create property drafts.');
  const body=await context.req.json().catch(()=>null);
  const input=validatePropertyDraft(body,user.id);
  const property=await store.createDraft(input);
  return context.json({success:true,message:'Property created successfully.',property},201);
 };
}
