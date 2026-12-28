import {Hono} from 'hono';
import {apiErrorHandler} from '../http/api-error';
import {createFirebaseGoogleLoginHandler} from './auth-firebase-google-login-route';
import type {FirebaseGoogleLoginRepository} from './auth-firebase-google-login.d1-repository';
import type {PasswordLoginAccount,PasswordLoginSession} from './auth-login-route';
import type {FirebaseIdentity} from './firebase-id-token';

export async function runFirebaseGoogleLoginSyntheticTests():Promise<Record<string,boolean>>{
 const base:PasswordLoginAccount={id:'google-user',fullName:'Google User',email:'google@example.invalid',phone:null,role:'USER',passwordHash:'',isActive:true,photoUrl:null};
 let uidLookups=0,emailLookups=0,links=0,creates=0,sessions=0,createInput:any=null;
 let mode='existing';
 const repo:FirebaseGoogleLoginRepository={
  async findByFirebaseUid(uid){uidLookups++;return mode==='existing'&&uid==='firebase-uid'?base:null;},
  async findByEmail(email){emailLookups++;if(mode==='link')return [{...base,id:'legacy-user'}];if(mode==='ambiguous')return [base,base];return [];},
  async linkFirebaseUid(id,uid){links++;return mode==='link'&&id==='legacy-user'&&uid==='firebase-uid'?{...base,id}:null;},
  async createGoogleAccount(input){creates++;createInput=input;return {...base,id:'new-google-user',email:input.email,fullName:input.fullName,photoUrl:input.photoUrl};},
  async createSession(account){sessions++;return {accessToken:'access-fixture',refreshToken:'refresh-fixture',user:{...account}} as PasswordLoginSession;},
 };
 const identity:FirebaseIdentity={uid:'firebase-uid',email:'google@example.invalid',emailVerified:true,signInProvider:'google.com',displayName:'Google Test',picture:'https://example.invalid/avatar.jpg',issuedAt:100,authTime:90,expiresAt:200};
 const app=new Hono();app.onError(apiErrorHandler);
 app.post('/firebase-login',createFirebaseGoogleLoginHandler(repo,{async verify(token){if(token==='bad')throw new Error('bad');if(token==='phone')return {...identity,signInProvider:'phone'};return identity;}}));
 const post=(body:unknown)=>app.request('/firebase-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const bad=await post({idToken:'bad'});const invalidTokenRejected=bad.status===401&&sessions===0;
 const phone=await post({idToken:'phone'});const nonGoogleProviderRejected=phone.status===401&&sessions===0;
 mode='none';const missing=await post({idToken:'valid'});const createAccountFlagRequired=missing.status===401&&sessions===0;
 mode='existing';const existing=await post({idToken:'valid'});const existingUidLogin=existing.status===200&&sessions===1;
 mode='link';const linked=await post({idToken:'valid'});const legacyEmailLinked=linked.status===200&&links===1;
 mode='ambiguous';const ambiguous=await post({idToken:'valid'});const ambiguousEmailRejected=ambiguous.status===409&&sessions===2;
 mode='none';const created=await post({idToken:'valid',createAccount:true});const createdPayload=await created.json() as {user?:Record<string,unknown>;accessToken?:string;refreshToken?:string};
 const newAccountCreated=created.status===200&&creates===1&&createInput?.uid==='firebase-uid'&&createInput?.email==='google@example.invalid'&&createdPayload.user?.id==='new-google-user'&&Boolean(createdPayload.accessToken&&createdPayload.refreshToken);
 const unknownFieldsRejected=(await post({idToken:'valid',role:'ADMIN'})).status===422;
 const malformedJson=(await app.request('/firebase-login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'})).status===400;
 return {invalidFirebaseTokenRejected:invalidTokenRejected,nonGoogleProviderRejected,createAccountFlagRequired,existingFirebaseUidLogin:existingUidLogin,legacyEmailLinking:legacyEmailLinked,ambiguousEmailLinkRejected:ambiguousEmailRejected,newGoogleAccountCreation:newAccountCreated,unknownFieldsRejected,malformedJsonRejected:malformedJson};
}
