import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import { resolvePublicProfilePhotoUrl } from './auth-me-route';
import type { FirebaseIdentity } from './firebase-id-token';
import type { FirebaseGoogleLoginRepository } from './auth-firebase-google-login.d1-repository';

interface Input{idToken:string;createAccount:boolean}
export const validateFirebaseGoogleLogin:JsonValidator<Input>=(value)=>{
  if(value===null||typeof value!=='object'||Array.isArray(value))return {success:false,issues:[{path:'',message:'Expected an object'}]};
  const input=value as Record<string,unknown>;const issues:Array<{path:string;message:string}>=[];
  for(const key of Object.keys(input))if(!['idToken','createAccount','phoneIdToken'].includes(key))issues.push({path:key,message:'Unknown field'});
  if(typeof input.idToken!=='string'||!input.idToken.trim()||input.idToken.length>16384)issues.push({path:'idToken',message:'A Firebase ID token is required'});
  if(input.createAccount!==undefined&&typeof input.createAccount!=='boolean')issues.push({path:'createAccount',message:'Expected a boolean'});
  if(input.phoneIdToken!==undefined&&typeof input.phoneIdToken!=='string')issues.push({path:'phoneIdToken',message:'Expected a string'});
  return issues.length?{success:false,issues}:{success:true,data:{idToken:(input.idToken as string).trim(),createAccount:input.createAccount===true}};
};

export interface FirebaseGoogleTokenVerifier{verify(idToken:string):Promise<FirebaseIdentity>}
export function createFirebaseGoogleLoginHandler(repository:FirebaseGoogleLoginRepository,verifier:FirebaseGoogleTokenVerifier){
 return async(context:Context)=>{
  const input=await parseValidatedJson(context.req.raw,validateFirebaseGoogleLogin);
  let identity:FirebaseIdentity;
  try{identity=await verifier.verify(input.idToken);}catch{throw new ApiError('unauthorized','Invalid Firebase ID token.');}
  if(identity.signInProvider!=='google.com')throw new ApiError('unauthorized','Sign in with Google to continue.');
  const email=identity.email?.trim().toLowerCase();
  if(!identity.uid||!email||identity.emailVerified!==true)throw new ApiError('unauthorized','A verified Google identity is required.');
  let account=await repository.findByFirebaseUid(identity.uid);
  if(!account){
   const matches=await repository.findByEmail(email);
   if(matches.length>1)throw new ApiError('conflict','Multiple RentItEase accounts use this email. Contact support before linking Google sign-in.');
   if(matches.length===1){
    const existing=matches[0];
    if(!existing.isActive)throw new ApiError('unauthorized','Your account has been deactivated.');
    account=await repository.linkFirebaseUid(existing.id,identity.uid);
    if(!account)throw new ApiError('conflict','This RentItEase account could not be safely linked to the Google identity.');
   }else{
    if(!input.createAccount)throw new ApiError('unauthorized','No RentItEase account exists for this Google account. Create an account to continue.');
    try{
     account=await repository.createGoogleAccount({uid:identity.uid,email,fullName:identity.displayName??'RentItEase User',photoUrl:identity.picture??null});
    }catch{ 
     const raced=await repository.findByFirebaseUid(identity.uid);
     if(raced){account=raced;}else{
      const emailRace=await repository.findByEmail(email);
      if(emailRace.length>0)throw new ApiError('conflict','A RentItEase account with this email already exists. Sign in to that account before linking Google.');
      throw new Error('Google account creation failed');
     }
    }
   }
  }
  if(!account||!account.isActive)throw new ApiError('unauthorized','Your account has been deactivated.');
  const session=await repository.createSession(account);
  return context.json({success:true,message:'Login successful.',user:{id:session.user.id,fullName:session.user.fullName,email:session.user.email,phone:session.user.phone,role:session.user.role,photoUrl:resolvePublicProfilePhotoUrl(session.user.photoUrl)},accessToken:session.accessToken,refreshToken:session.refreshToken});
 };
}
