import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import type { PhoneOtpLoginRepository } from './auth-phone-otp-login.d1-repository';
import { resolvePublicProfilePhotoUrl } from './auth-me-route';
import type { FirebasePhoneTokenVerifier } from './auth-verified-registration-route';

interface PhoneOtpLoginInput { idToken: string }
export const validatePhoneOtpLogin: JsonValidator<PhoneOtpLoginInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {success:false,issues:[{path:'',message:'Expected an object'}]};
  }
  const input=value as Record<string,unknown>;
  const issues:Array<{path:string;message:string}>=[];
  for(const key of Object.keys(input)) if(key!=='idToken') issues.push({path:key,message:'Unknown field'});
  if(typeof input.idToken!=='string'||!input.idToken.trim()||input.idToken.length>16384) {
    issues.push({path:'idToken',message:'A valid Firebase phone ID token is required'});
  }
  return issues.length?{success:false,issues}:{success:true,data:{idToken:(input.idToken as string).trim()}};
};

/** Exchanges Firebase phone-OTP proof for the existing RentItEase application session. */
export function createPhoneOtpLoginHandler(
  repository: PhoneOtpLoginRepository,
  firebase: FirebasePhoneTokenVerifier,
) {
  return async (context:Context) => {
    const input=await parseValidatedJson(context.req.raw,validatePhoneOtpLogin);
    let phone:string|null;
    try { phone=await firebase.verifyPhoneIdToken(input.idToken); }
    catch { throw new ApiError('unauthorized','Invalid Firebase phone verification token.'); }
    if(!phone) throw new ApiError('unauthorized','Verified phone number not found in Firebase token.');
    const account=await repository.findActivePhoneAccount(phone);
    if(!account) throw new ApiError('unauthorized','No account exists for this phone.');
    const session=await repository.createSession(account);
    return context.json({
      success:true,
      message:'Login successful.',
      user:{id:session.user.id,fullName:session.user.fullName,email:session.user.email,phone:session.user.phone,role:session.user.role,photoUrl:resolvePublicProfilePhotoUrl(session.user.photoUrl)},
      accessToken:session.accessToken,
      refreshToken:session.refreshToken,
    });
  };
}
