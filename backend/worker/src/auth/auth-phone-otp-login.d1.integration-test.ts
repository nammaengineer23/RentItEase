import bcrypt from 'bcryptjs';
import { D1PhoneOtpLoginRepository } from './auth-phone-otp-login.d1-repository';

interface Statement{bind(...values:unknown[]):Statement;first<T>():Promise<T|null>;run():Promise<{success:boolean;meta:{changes:number}}>}
interface TestD1{prepare(sql:string):Statement}

export async function runD1PhoneOtpLoginIntegrationTests(db:TestD1,accessSecret:string,refreshSecret:string):Promise<Record<string,boolean>>{
  const suffix=crypto.randomUUID();
  const digits='98'+Array.from(suffix.slice(0,8),c=>String(c.charCodeAt(0)%10)).join('');
  const digitsB='97'+Array.from(suffix.slice(8,16),c=>String(c.charCodeAt(0)%10)).join('');
  const digitsC='96'+Array.from(suffix.slice(16,24),c=>String(c.charCodeAt(0)%10)).join('');
  const normalized='+91'+digits;
  const allDigits='91'+digitsB;
  const now=new Date('2026-12-07T08:00:00.000Z');
  const ids=[0,1,2,3].map(i=>`phone-login-${i}-${suffix}`);
  const emails=ids.map((id)=>`${id}@example.invalid`);
  const repository=new D1PhoneOtpLoginRepository(db,accessSecret,refreshSecret,()=>now,()=>`refresh-${suffix}`);
  const checks:Record<string,boolean>={};
  try{
    for(let i=0;i<4;i++){
      const phone=i===0?normalized:i===1?allDigits:i===2?digitsC:'+919999999999';
      const active=i===3?0:1;
      const result=await db.prepare('INSERT INTO "User" ("id","fullName","email","phone","role","passwordHash","isActive","updatedAt","photoUrl") VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(ids[i],`Phone Login ${i}`,emails[i],phone,'USER',await bcrypt.hash('FixturePassword123',10),active,now.toISOString(),null).run();
      if(!result.success||result.meta.changes!==1)throw new Error('Could not create phone-login D1 fixture');
    }
    checks.realD1NormalizedE164Lookup=(await repository.findActivePhoneAccount(normalized))?.id===ids[0];
    checks.realD1AllDigitsLookup=(await repository.findActivePhoneAccount('+91'+digitsB))?.id===ids[1];
    checks.realD1LastTenDigitLookup=(await repository.findActivePhoneAccount('+91'+digitsC))?.id===ids[2];
    const inactivePhone='+919999999999';
    checks.realD1InactiveAccountRejected=(await repository.findActivePhoneAccount(inactivePhone))===null;
    const account=await repository.findActivePhoneAccount(normalized);
    if(!account)throw new Error('Active phone fixture was not found');
    const session=await repository.createSession(account);
    const row=await db.prepare('SELECT "userId","hashedToken","expiresAt" FROM "RefreshToken" WHERE "userId"=?').bind(account.id).first<{userId:string;hashedToken:string;expiresAt:string}>();
    checks.realD1SessionPersisted=Boolean(row&&row.userId===account.id&&row.hashedToken!==session.refreshToken&&new Date(row.expiresAt).getTime()===now.getTime()+7*24*60*60*1000);
    if(Object.values(checks).some(v=>v!==true))throw new Error('One or more phone OTP D1 checks failed');
    return checks;
  }finally{
    for(const id of ids)await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(id).run().catch(()=>undefined);
  }
}
