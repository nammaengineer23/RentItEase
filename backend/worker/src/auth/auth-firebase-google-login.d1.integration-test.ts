import {D1FirebaseGoogleLoginRepository} from './auth-firebase-google-login.d1-repository';

interface Statement{bind(...values:unknown[]):Statement;first<T>():Promise<T|null>;run():Promise<{success:boolean;meta:{changes:number}}>}
interface TestD1{prepare(sql:string):Statement}

export async function runD1FirebaseGoogleLoginIntegrationTests(db:TestD1,accessSecret:string,refreshSecret:string):Promise<Record<string,boolean>>{
 const suffix=crypto.randomUUID();const now=new Date('2026-12-07T08:00:00.000Z');
 const ids=['legacy','google','other'].map(x=>x+'-'+suffix);
 const emails=ids.map(x=>x+'@example.invalid');const uids=['firebase-'+suffix,'google-'+suffix];
 const repository=new D1FirebaseGoogleLoginRepository(db,accessSecret,refreshSecret,()=>now,()=>crypto.randomUUID());
 const checks:Record<string,boolean>={};
 try{
  for(let i=0;i<2;i++){
   const result=await db.prepare('INSERT INTO "User" ("id","fullName","email","phone","role","passwordHash","isActive","updatedAt","photoUrl","firebaseUid") VALUES (?,?,?,NULL,\'USER\',\'\',1,?,NULL,?)').bind(ids[i],`Google Fixture ${i}`,emails[i],now.toISOString(),i===1?uids[1]:null).run();
   if(!result.success||result.meta.changes!==1)throw new Error('Could not create Google-login D1 fixture');
  }
  checks.realD1FirebaseUidLookup=(await repository.findByFirebaseUid(uids[1]))?.id===ids[1];
  checks.realD1CaseInsensitiveEmailLookup=(await repository.findByEmail(emails[0].toUpperCase()))[0]?.id===ids[0];
  checks.realD1ConditionalUidLink=(await repository.linkFirebaseUid(ids[0],uids[0]))?.id===ids[0];
  checks.realD1UidUniquenessConflict=(await repository.linkFirebaseUid(ids[0],uids[1]))===null;
  const created=await repository.createGoogleAccount({uid:'created-'+suffix,email:emails[2],fullName:'Created Google',photoUrl:'https://example.invalid/avatar.jpg'});
  checks.realD1GoogleAccountCreation=created.email===emails[2]&&created.role==='USER'&&created.isActive;
  const session=await repository.createSession(created);
  const stored=await db.prepare('SELECT "userId","hashedToken" FROM "RefreshToken" WHERE "userId"=?').bind(created.id).first<{userId:string;hashedToken:string}>();
  checks.realD1RefreshSessionPersisted=Boolean(stored&&stored.userId===created.id&&stored.hashedToken!==session.refreshToken);
  if(Object.values(checks).some(value=>value!==true))throw new Error('Google login D1 integration check failed');
  return checks;
 }finally{
  for(const id of [...ids, ...(checks.realD1GoogleAccountCreation?[(await repository.findByEmail(emails[2]))[0]?.id??'']:[])])if(id)await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(id).run().catch(()=>undefined);
 }
}
