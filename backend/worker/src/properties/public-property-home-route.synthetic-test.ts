import {Hono} from 'hono';
import {createPublicPropertyHomeHandler} from './public-property-home-route';
export async function runPublicPropertyHomeSyntheticTests():Promise<Record<string,boolean>>{
 const property:any={id:'home-1',title:'Home listing',pricePaise:900000n,securityDepositPaise:100000n,
  askingPricePaise:null,dailyRentPaise:null,images:[{id:'img',objectKey:'private/key',imageUrl:'https://legacy.invalid'}],
  surveyReference:'private',videoUrl:'https://legacy.invalid/video',videoPublicId:'legacy'};
 let featuredCalls=0,latestCalls=0,favoriteCalls=0,ratingCalls=0,localityCalls=0;
 const app=new Hono();app.get('/properties/home',createPublicPropertyHomeHandler({
  async featured(){featuredCalls++;return [property];},
  async latest(){latestCalls++;return [property];},
  async mostFavorited(){favoriteCalls++;return [{...property,_count:{favorites:7}}];},
  async topRated(){ratingCalls++;return [{...property,reviews:[{rating:4},{rating:5}]},{...property,id:'home-2',reviews:[{rating:3}]}];},
  async popularLocalities(){localityCalls++;return [{city:'Bengaluru',locality:'Indiranagar',_count:{id:4}}];},
 }));
 const response=await app.request('/properties/home');const body=await response.json() as any;
 const safe=response.status===200&&body.featured[0].price===9000&&body.latest.length===1&&
  !('surveyReference'in body.latest[0])&&!('videoUrl'in body.latest[0])&&
  !('objectKey'in body.latest[0].images[0])&&!('imageUrl'in body.latest[0].images[0]);
 return {featuredLatestAndLocalitiesReturned:safe&&body.popularLocalities[0].city==='Bengaluru',
  mostFavoritedCountReturned:body.mostFavorited[0].favorites===7&&!('_count'in body.mostFavorited[0]),
  topRatedAverageAndSortReturned:body.topRated[0].averageRating===4.5&&body.topRated[0].totalReviews===2&&body.topRated[1].averageRating===3,
  allHomeSectionsQueried:featuredCalls===1&&latestCalls===1&&favoriteCalls===1&&ratingCalls===1&&localityCalls===1};
}
