import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import {createPublicPropertyListHandler,parsePublicPropertyQuery} from './public-property-list-route';
export async function runPublicPropertyListSyntheticTests():Promise<Record<string,boolean>> {
 const seen:{input?:unknown}={};
 const store={async listPublic(input:any){seen.input=input;return {total:1,rows:[{
  id:'pub-1',title:'Published home',pricePaise:2500000n,securityDepositPaise:5000000n,
  askingPricePaise:null,dailyRentPaise:null,lifecycleStatus:'PUBLISHED',isVerified:true,isAvailable:true,
  surveyReference:'private-survey',videoUrl:'https://legacy.invalid/video',videoPublicId:'property-videos/private',
  images:[{id:'img-1',objectKey:'private/r2/key',imageUrl:'https://legacy.invalid/image',publicId:'legacy-key',displayOrder:0}],
  amenities:[{amenityId:'wifi'}],owner:{id:'owner-1',fullName:'Owner'}
 }]};}};
 const app=new Hono();app.onError(apiErrorHandler);app.get('/properties',createPublicPropertyListHandler(store));
 const response=await app.request('/properties?city=Bengaluru&transactionType=RENT&page=2&limit=5');
 const body=await response.json() as any;const property=body.data?.[0];
 const safe=response.status===200&&body.pagination.page===2&&property.price===25000&&property.securityDeposit===50000&&
  !('surveyReference'in property)&&!('videoUrl'in property)&&!('videoPublicId'in property)&&
  !('objectKey'in property.images[0])&&!('imageUrl'in property.images[0])&&!('publicId'in property.images[0]);
 const query=(seen.input as any)?.city==='Bengaluru'&&(seen.input as any)?.transactionType==='RENT';
 let invalidRejected=false;try{parsePublicPropertyQuery('https://example.invalid/properties?sortBy=ownerId');}catch{invalidRejected=true;}
 let invalidEnumRejected=false;try{parsePublicPropertyQuery('https://example.invalid/properties?transactionType=UNKNOWN');}catch{invalidEnumRejected=true;}
 let invertedRangeRejected=false;try{parsePublicPropertyQuery('https://example.invalid/properties?minPrice=500&maxPrice=100');}catch{invertedRangeRejected=true;}
 let fractionalPaginationRejected=false;try{parsePublicPropertyQuery('https://example.invalid/properties?page=1.5');}catch{fractionalPaginationRejected=true;}
 return {publishedPropertyListReturnsSafeSerializedRows:safe,filtersArePassedToStore:query,sortFieldIsAllowlisted:invalidRejected,transactionTypeIsValidated:invalidEnumRejected,invertedRangeRejected,fractionalPaginationRejected};
}
