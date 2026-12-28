import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import {createPublicPropertyDetailHandler} from './public-property-detail-route';
export async function runPublicPropertyDetailSyntheticTests():Promise<Record<string,boolean>>{
 const base:any={id:'published-1',title:'Public home',pricePaise:1200000n,securityDepositPaise:2400000n,
  askingPricePaise:null,dailyRentPaise:null,isVerified:true,isAvailable:true,lifecycleStatus:'PUBLISHED',viewCount:7,
  surveyReference:'private-survey',videoUrl:'https://legacy.invalid/video',videoPublicId:'legacy-video',
  images:[{id:'image-1',objectKey:'private/r2/image',imageUrl:'https://legacy.invalid/image',publicId:'legacy-id'}],
  owner:{id:'owner-1',fullName:'Owner'},amenities:[{amenityId:'wifi'}]};
 let requested='';
 const app=new Hono();app.onError(apiErrorHandler);
 app.get('/properties/:id',createPublicPropertyDetailHandler({async findPublishedById(id){requested=id;return id==='published-1'?base:null;}}));
 const found=await app.request('/properties/published-1');const body=await found.json() as any;const p=body.property;
 const safe=found.status===200&&p.views===7&&p.price===12000&&!('surveyReference'in p)&&!('videoUrl'in p)&&!('videoPublicId'in p)&&
  !('objectKey'in p.images[0])&&!('imageUrl'in p.images[0])&&!('publicId'in p.images[0]);
 const requestedPublishedId=requested==='published-1';
 const missing=await app.request('/properties/draft-1');
 const missingHidden=missing.status===404;
 return {publishedDetailReturnsSafeProperty:safe,privateOrMissingPropertyIsHidden:missingHidden,requestedIdPassedToStore:requestedPublishedId};
}
