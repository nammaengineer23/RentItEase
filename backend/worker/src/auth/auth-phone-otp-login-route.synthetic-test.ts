import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createPhoneOtpLoginHandler } from './auth-phone-otp-login-route';
import type { PhoneOtpLoginRepository } from './auth-phone-otp-login.d1-repository';
import type { PasswordLoginAccount, PasswordLoginSession } from './auth-login-route';

export async function runPhoneOtpLoginSyntheticTests():Promise<Record<string,boolean>> {
  const account:PasswordLoginAccount={id:'phone-user',fullName:'Phone User',email:'phone@example.invalid',phone:'+919876543210',role:'USER',passwordHash:'unused',isActive:true,photoUrl:'profile-images/phone-user/avatar.jpg'};
  let sessionCount=0, lookupCount=0, receivedPhone='';
  const repository:PhoneOtpLoginRepository={
    async findActivePhoneAccount(phone){lookupCount++;receivedPhone=phone;return phone==='+919876543210'?account:null;},
    async createSession(user){sessionCount++;return {accessToken:'access-fixture',refreshToken:'refresh-fixture',user:{id:user.id,fullName:user.fullName,email:user.email,phone:user.phone,role:user.role,photoUrl:null}} as PasswordLoginSession;},
  };
  const app=new Hono();app.onError(apiErrorHandler);
  app.post('/login/phone-otp',createPhoneOtpLoginHandler(repository,{
    async verifyPhoneIdToken(token){if(token==='invalid')throw new Error('invalid');if(token==='missing-phone')return null;return token==='valid'?'+919876543210':'+919999999999';},
  }));
  const post=(body:unknown)=>app.request('/login/phone-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const invalid=await post({idToken:'invalid'});
  const invalidTokenRejected=invalid.status===401&&lookupCount===0;
  const noPhone=await post({idToken:'missing-phone'});
  const missingPhoneClaimRejected=noPhone.status===401&&lookupCount===0;
  const unknown=await post({idToken:'unknown'});
  const unknownPhoneRejected=unknown.status===401&&sessionCount===0;
  const success=await post({idToken:'valid'});
  const payload=await success.json() as {success?:boolean;user?:Record<string,unknown>;accessToken?:string;refreshToken?:string};
  const successfulSession=success.status===200&&payload.success===true&&payload.user?.id==='phone-user'&&Boolean(payload.accessToken&&payload.refreshToken);
  const phoneNormalized=receivedPhone==='+919876543210';
  const tokenNotEchoed=!('idToken' in payload)&&!Object.values(payload).some((value)=>value==='valid');
  const privatePhotoKeyNotExposed=payload.user?.photoUrl===null;
  const extra=await post({idToken:'valid',role:'ADMIN'});
  const unknownFieldRejected=extra.status===422&&sessionCount===1;
  const malformed=await app.request('/login/phone-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
  return {invalidFirebaseTokenRejected:invalidTokenRejected,missingPhoneClaimRejected,unknownPhoneAccountRejected:unknownPhoneRejected,successfulPhoneLoginCreatesSession:successfulSession,verifiedPhonePassedToCanonicalLookup:phoneNormalized,firebaseTokenNotEchoed:tokenNotEchoed,privatePhotoKeyNotExposed,unknownFieldsRejected:unknownFieldRejected,malformedJsonRejected:malformed.status===400};
}
