import bcrypt from 'bcryptjs';
import { D1VerifiedRegistrationRepository, type VerifiedRegistrationInput } from './auth-verified-registration.d1-repository';

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T|null>;
  run(): Promise<{success:boolean;meta:{changes:number}}>;
}
interface TestD1 { prepare(sql:string):Statement; }

export async function runD1VerifiedRegistrationIntegrationTests(db:TestD1,accessSecret:string,refreshSecret:string):Promise<Record<string,boolean>> {
  const suffix=crypto.randomUUID();
  const email=`verified-registration-${suffix}@example.invalid`;
  const phone=`+9198${suffix.slice(0,8).replace(/[a-f]/g, digit => String('abcdef'.indexOf(digit)+4))}`;
  const now=new Date('2026-12-07T07:00:00.000Z');
  const repository=new D1VerifiedRegistrationRepository(db,accessSecret,refreshSecret,()=>now,()=>`verified-${suffix}`);
  const input:VerifiedRegistrationInput={fullName:'Verified Registration Fixture',email,phone,password:'Passw0rd!'};
  let userId:string|undefined;
  const checks:Record<string,boolean>={};
  try {
    checks.realD1EmailInitiallyAvailable=!(await repository.emailExists(email));
    checks.realD1PhoneInitiallyAvailable=!(await repository.phoneExists(phone));
    const session=await repository.createAccount(input);
    userId=session.user.id;
    checks.realD1UserCreated=session.user.email===email && session.user.phone===phone && session.user.role==='USER';
    const row=await db.prepare('SELECT "id","passwordHash","isActive","role" FROM "User" WHERE "email" = ?').bind(email).first<{id:string;passwordHash:string;isActive:number;role:string}>();
    checks.realD1PasswordStoredAsBcrypt=Boolean(row && row.passwordHash!==input.password && await bcrypt.compare(input.password,row.passwordHash));
    checks.realD1DefaultRoleAndActive=row?.role==='USER' && row.isActive===1;
    checks.realD1EmailUniquenessDetected=await repository.emailExists(email);
    checks.realD1PhoneUniquenessDetected=await repository.phoneExists(phone);
    const refresh=await db.prepare('SELECT "userId","hashedToken","expiresAt" FROM "RefreshToken" WHERE "userId" = ?').bind(userId).first<{userId:string;hashedToken:string;expiresAt:string}>();
    checks.realD1RefreshSessionPersisted=Boolean(refresh && refresh.userId===userId && refresh.hashedToken!==session.refreshToken && new Date(refresh.expiresAt).getTime()===now.getTime()+7*24*60*60*1000);
    if(Object.values(checks).some(value=>value!==true)) throw new Error('One or more D1 verified-registration checks failed');
    return checks;
  } finally {
    if(userId) await db.prepare('DELETE FROM "User" WHERE "id" = ?').bind(userId).run().catch(()=>undefined);
  }
}
