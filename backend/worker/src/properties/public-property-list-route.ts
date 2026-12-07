import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type PublicPropertyQuery = {
  search?: string; city?: string; locality?: string; pincode?: string;
  transactionType?: string; propertyType?: string; furnishing?: string;
  bedrooms?: number; bathrooms?: number; minPrice?: number; maxPrice?: number;
  minArea?: number; maxArea?: number; parking?: boolean; petFriendly?: boolean;
  amenities?: string[]; page: number; limit: number; sortBy: string; order: 'asc'|'desc';
};
export interface PublicPropertyRow extends Record<string, unknown> {
  pricePaise: bigint|number|string; securityDepositPaise: bigint|number|string;
  askingPricePaise?: bigint|number|string|null; dailyRentPaise?: bigint|number|string|null;
  images?: Array<Record<string, unknown>>; amenities?: Array<Record<string, unknown>>;
}
export interface PublicPropertyStore {
  listPublic(input: PublicPropertyQuery): Promise<{rows:PublicPropertyRow[];total:number}>;
}
const transactionTypes=['RENT','LEASE','SALE','SITE_RENT','SITE_LEASE','SITE_SALE'];
const propertyTypes=['APARTMENT','HOUSE','LAND','VILLA','STUDIO','ROOM','PG'];
const furnishings=['UNFURNISHED','SEMI_FURNISHED','FULLY_FURNISHED'];
const sortFields=['createdAt','pricePaise','area','bedrooms','bathrooms','title'];
function bad(message:string):never { throw new ApiError('bad_request',message); }
function numeric(value:string|null,key:string,min:number,max:number):number|undefined {
 if(value===null)return undefined;
 if(!/^-?\d+(\.\d+)?$/.test(value))bad(`Invalid ${key}.`);
 const n=Number(value);if(!Number.isFinite(n)||n<min||n>max)bad(`Invalid ${key}.`);return n;
}
function booleanValue(value:string|null,key:string):boolean|undefined {
 if(value===null)return undefined;if(value==='true')return true;if(value==='false')return false;bad(`Invalid ${key}.`);
}
export function parsePublicPropertyQuery(url:string):PublicPropertyQuery {
 const q=new URL(url).searchParams;
 const text=(key:string,max:number)=>{const v=q.get(key);if(v===null)return undefined;if(v.length>max)bad(`Invalid ${key}.`);return v;};
 const enumValue=(key:string,values:string[])=>{const v=text(key,40);if(v!==undefined&&!values.includes(v))bad(`Invalid ${key}.`);return v;};
 const page=numeric(q.get('page'),'page',1,100000)??1;
 const limit=numeric(q.get('limit'),'limit',1,100)??10;
 if(!Number.isInteger(page)||!Number.isInteger(limit))bad('Pagination values must be integers.');
 const sortBy=text('sortBy',30)??'createdAt';if(!sortFields.includes(sortBy))bad('Invalid sortBy.');
 const order=(text('order',4)??'desc').toLowerCase();if(order!=='asc'&&order!=='desc')bad('Invalid order.');
 const bedrooms=numeric(q.get('bedrooms'),'bedrooms',0,100);
 const bathrooms=numeric(q.get('bathrooms'),'bathrooms',0,100);
 if((bedrooms!==undefined&&!Number.isInteger(bedrooms))||(bathrooms!==undefined&&!Number.isInteger(bathrooms)))bad('Bedroom and bathroom filters must be integers.');
 const minPrice=numeric(q.get('minPrice'),'minPrice',0,1e12);
 const maxPrice=numeric(q.get('maxPrice'),'maxPrice',0,1e12);
 const minArea=numeric(q.get('minArea'),'minArea',0,1e9);
 const maxArea=numeric(q.get('maxArea'),'maxArea',0,1e9);
 if(minPrice!==undefined&&maxPrice!==undefined&&minPrice>maxPrice)bad('minPrice cannot exceed maxPrice.');
 if(minArea!==undefined&&maxArea!==undefined&&minArea>maxArea)bad('minArea cannot exceed maxArea.');
 const rawAmenities=text('amenities',400);
 const amenities=rawAmenities?.split(',').map(x=>x.trim()).filter(Boolean);
 if(amenities&&(!amenities.length||amenities.length>20||amenities.some(x=>x.length>100)))bad('Invalid amenities.');
 return {
  search:text('search',100),city:text('city',100),locality:text('locality',100),pincode:text('pincode',20),
  transactionType:enumValue('transactionType',transactionTypes),propertyType:enumValue('propertyType',propertyTypes),
  furnishing:enumValue('furnishing',furnishings),bedrooms,bathrooms,minPrice,maxPrice,minArea,maxArea,parking:booleanValue(q.get('parking'),'parking'),
  petFriendly:booleanValue(q.get('petFriendly'),'petFriendly'),amenities,page,limit,sortBy,order,
 };
}
function rupees(value:bigint|number|string|null|undefined):number|null {
 if(value===null||value===undefined)return null;
 return Number(value)/100;
}
export function serializePublicProperty(row:PublicPropertyRow):Record<string,unknown> {
 const {pricePaise,securityDepositPaise,askingPricePaise,dailyRentPaise,videoUrl: _videoUrl,
  videoPublicId: _videoPublicId,surveyReference: _surveyReference,images=[],...rest}=row;
 const safeImages=images.map(image=>{const {objectKey,_objectKey,imageUrl,publicId,...safe}=image;return safe;});
 return {...rest,price:rupees(pricePaise),securityDeposit:rupees(securityDepositPaise),
  askingPrice:rupees(askingPricePaise),dailyRent:rupees(dailyRentPaise),images:safeImages};
}
export function createPublicPropertyListHandler(store:PublicPropertyStore) {
 return async(context:Context)=>{
  const query=parsePublicPropertyQuery(context.req.url);
  const result=await store.listPublic(query);
  const data=result.rows.map(serializePublicProperty);
  return context.json({success:true,data,pagination:{total:result.total,page:query.page,limit:query.limit,totalPages:Math.ceil(result.total/query.limit)}});
 };
}
