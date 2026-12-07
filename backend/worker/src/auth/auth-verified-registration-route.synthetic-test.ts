import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createVerifiedRegistrationHandler } from './auth-verified-registration-route';
import type { VerifiedRegistrationRepository, VerifiedRegistrationInput } from './auth-verified-registration.d1-repository';
import type { PasswordLoginSession } from './auth-login-route';

function base64url(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
async function proof(email: string, secret: string, now: number, override: Record<string,unknown> = {}): Promise<string> {
  const head = base64url({alg:'HS256',typ:'JWT'});
  const body = base64url({type:'SIGNUP_EMAIL',email,iat:now,exp:now+600,...override});
  const input = head+'.'+body;
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature = await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(input));
  let binary=''; for(const byte of new Uint8Array(signature)) binary+=String.fromCharCode(byte);
  return input+'.'+btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}

export async function runVerifiedRegistrationSyntheticTests(): Promise<Record<string,boolean>> {
  const now = new Date('2026-12-07T07:00:00.000Z');
  const seconds = Math.floor(now.getTime()/1000);
  const secret = 'verified-registration-synthetic-secret-32';
  const accounts: VerifiedRegistrationInput[] = [];
  let sessionCreates = 0;
  let emailTaken = false;
  let phoneTaken = false;
  let firebaseCalls = 0;
  const repository: VerifiedRegistrationRepository = {
    async emailExists(email) { return emailTaken || accounts.some(a=>a.email===email); },
    async phoneExists(phone) { return phoneTaken || accounts.some(a=>a.phone===phone); },
    async createAccount(input) {
      accounts.push(input); sessionCreates++;
      return {accessToken:'access-fixture',refreshToken:'refresh-fixture',user:{id:'new-user',fullName:input.fullName,email:input.email,phone:input.phone,role:'USER',photoUrl:null}} as PasswordLoginSession;
    },
  };
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/register',createVerifiedRegistrationHandler(repository,secret,{
    async verifyPhoneIdToken(token) { firebaseCalls++; return token==='valid-firebase-token' ? '+919876543210' : '+919999999999'; },
  },()=>now));
  const post=(body:unknown)=>app.request('/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const validProof=await proof('person@example.invalid',secret,seconds);
  const base={fullName:'Person Test',email:' PERSON@EXAMPLE.INVALID ',password:'Passw0rd!',emailVerificationToken:validProof};

  const missingPhoneToken=await post({...base,phone:'+919876543210'});
  const phoneProofRequired=missingPhoneToken.status===401 && accounts.length===0;
  const mismatch=await post({...base,phone:'+919876543210',phoneIdToken:'wrong-firebase-token'});
  const mismatchedPhoneRejected=mismatch.status===401 && accounts.length===0;
  const successful=await post({...base,phone:'9876543210',phoneIdToken:'valid-firebase-token'});
  const response=await successful.json() as {success?:boolean;message?:string;user?:Record<string,unknown>;accessToken?:string;refreshToken?:string};
  const registrationCreated=successful.status===200 && response.success===true && response.user?.email==='person@example.invalid' && response.user?.role==='USER' && Boolean(response.accessToken&&response.refreshToken);
  const phoneNormalized=accounts[0]?.phone==='+919876543210';
  const sessionOnlyAfterValid= sessionCreates===1 && firebaseCalls===2;
  const duplicateEmail=await post({...base});
  const duplicateEmailRejected=duplicateEmail.status===409 && sessionCreates===1;
  phoneTaken=true;
  const duplicatePhone=await post({...base,email:'other@example.invalid',emailVerificationToken:await proof('other@example.invalid',secret,seconds),phone:'+919876543210',phoneIdToken:'valid-firebase-token'});
  const duplicatePhoneRejected=duplicatePhone.status===409 && sessionCreates===1;
  const wrongEmailProof=await post({...base,email:'other@example.invalid'});
  const proofBoundToEmail=wrongEmailProof.status===401;
  const expiredProof=await post({...base,emailVerificationToken:await proof('person@example.invalid',secret,seconds-700)});
  const expiredProofRejected=expiredProof.status===401;
  const unknownField=await post({...base,role:'ADMIN'});
  const unknownFieldRejected=unknownField.status===422;
  const malformed=await app.request('/register',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
  return {
    phoneRequiresFirebaseProof:phoneProofRequired,
    mismatchedFirebasePhoneRejected:mismatchedPhoneRejected,
    verifiedRegistrationCreatesUserAndSession:registrationCreated,
    phoneNumberNormalizedToIndiaE164:phoneNormalized,
    sessionOnlyCreatedAfterAllProofs:sessionOnlyAfterValid,
    duplicateEmailRejected:duplicateEmailRejected,
    duplicatePhoneRejected:duplicatePhoneRejected,
    emailProofBoundToNormalizedEmail:proofBoundToEmail,
    expiredEmailProofRejected:expiredProofRejected,
    roleTamperingRejected:unknownFieldRejected,
    malformedJsonRejected:malformed.status===400,
  };
}
