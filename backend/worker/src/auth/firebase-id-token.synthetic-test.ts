import { verifyFirebaseIdToken } from './firebase-id-token';

function encode(value: unknown): string {
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
function encodeBytes(bytes: Uint8Array): string {
  let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}

export async function runFirebaseIdTokenSyntheticTests():Promise<Record<string,boolean>> {
  const projectId='rentitease-test';
  const now=1_800_000_000;
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const exported=await crypto.subtle.exportKey('jwk',pair.publicKey);
  const jwk={...exported,kid:'test-kid',alg:'RS256',use:'sig',kty:'RSA'};
  let jwksFetches=0;
  const fetcher=(async()=>{jwksFetches++;return new Response(JSON.stringify({keys:[jwk]}),{status:200,headers:{'content-type':'application/json','cache-control':'public, max-age=3600'}});}) as typeof fetch;
  const claims={iss:`https://securetoken.google.com/${projectId}`,aud:projectId,sub:'firebase-test-uid',iat:now-60,auth_time:now-120,exp:now+300,phone_number:'+919876543210',email:'google@example.invalid',email_verified:true,name:'Google Test',picture:'https://example.invalid/avatar.jpg',firebase:{sign_in_provider:'google.com'}};
  const head=encode({alg:'RS256',typ:'JWT',kid:'test-kid'});
  const body=encode(claims);
  const signingInput=head+'.'+body;
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(signingInput));
  const token=signingInput+'.'+encodeBytes(new Uint8Array(signature));
  const identity=await verifyFirebaseIdToken(token,{projectId,fetcher,nowSeconds:now});
  const validPhoneClaim=identity.phoneNumber==='+919876543210'&&identity.uid==='firebase-test-uid';
  const googleClaimsAccepted=identity.signInProvider==='google.com'&&identity.email==='google@example.invalid'&&identity.emailVerified===true&&identity.displayName==='Google Test'&&identity.picture==='https://example.invalid/avatar.jpg';
  await verifyFirebaseIdToken(token,{projectId,fetcher,nowSeconds:now});
  const jwksCacheReused=jwksFetches===1;
  const wrongAudience=await verifyFirebaseIdToken(token,{projectId:'another-project',fetcher,nowSeconds:now}).then(()=>false).catch(()=>true);
  const tamperedParts=token.split('.');
  tamperedParts[1]=encode({...claims,phone_number:'+919999999999'});
  const tampered=tamperedParts.join('.');
  const invalidSignature=await verifyFirebaseIdToken(tampered,{projectId,fetcher,nowSeconds:now}).then(()=>false).catch(()=>true);
  return {validRs256PhoneClaimAccepted:validPhoneClaim,googleIdentityClaimsAccepted:googleClaimsAccepted,jwksCachedBetweenVerifications:jwksCacheReused,wrongAudienceRejected:wrongAudience,invalidSignatureRejected:invalidSignature};
}
