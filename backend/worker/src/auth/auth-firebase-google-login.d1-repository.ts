import { D1AuthLoginRepository, type AuthLoginD1 } from './auth-login.d1-repository';
import type { PasswordLoginAccount, PasswordLoginSession } from './auth-login-route';

export interface FirebaseGoogleLoginRepository {
  findByFirebaseUid(uid:string):Promise<PasswordLoginAccount|null>;
  findByEmail(email:string):Promise<PasswordLoginAccount[]>;
  linkFirebaseUid(userId:string,uid:string):Promise<PasswordLoginAccount|null>;
  createGoogleAccount(input:{uid:string;email:string;fullName:string;photoUrl:string|null}):Promise<PasswordLoginAccount>;
  createSession(account:PasswordLoginAccount):Promise<PasswordLoginSession>;
}

export class D1FirebaseGoogleLoginRepository implements FirebaseGoogleLoginRepository {
  private readonly sessions:D1AuthLoginRepository;
  constructor(private readonly db:AuthLoginD1,accessSecret:string,refreshSecret:string,clock:()=>Date=()=>new Date(),createId:()=>string=()=>crypto.randomUUID()){
    this.sessions=new D1AuthLoginRepository(db,accessSecret,refreshSecret,clock,createId);
  }
  private map(row:{id:string;fullName:string;email:string;phone:string|null;role:string;passwordHash:string;isActive:number|boolean;photoUrl:string|null;deletedAt?:string|null}):PasswordLoginAccount {
    return {...row,isActive:(row.isActive===true||row.isActive===1)&&!row.deletedAt};
  }
  async findByFirebaseUid(uid:string):Promise<PasswordLoginAccount|null>{
    const row=await this.db.prepare('SELECT "id","fullName","email","phone","role","passwordHash","isActive","photoUrl","deletedAt" FROM "User" WHERE "firebaseUid"=? LIMIT 1').bind(uid).first<any>();
    return row?this.map(row):null;
  }
  async findByEmail(email:string):Promise<PasswordLoginAccount[]>{
    const count=await this.db.prepare('SELECT COUNT(*) AS "count" FROM "User" WHERE lower("email")=lower(?)').bind(email).first<{count:number}>();
    if(!count||count.count===0)return [];
    const row=await this.db.prepare('SELECT "id","fullName","email","phone","role","passwordHash","isActive","photoUrl","deletedAt" FROM "User" WHERE lower("email")=lower(?) LIMIT 1').bind(email).first<any>();
    if(!row)return [];
    const account=this.map(row);
    return count.count>1?[account,account]:[account];
  }
  async linkFirebaseUid(userId:string,uid:string):Promise<PasswordLoginAccount|null>{
    const owner=await this.findByFirebaseUid(uid);
    if(owner&&owner.id!==userId)return null;
    const result=await this.db.prepare('UPDATE "User" SET "firebaseUid"=?,"updatedAt"=? WHERE "id"=? AND "firebaseUid" IS NULL AND "isActive"=1 AND "deletedAt" IS NULL').bind(uid,new Date().toISOString(),userId).run();
    if(!result.success||result.meta.changes!==1){
      const existing=await this.findByFirebaseUid(uid);
      return existing?.id===userId?existing:null;
    }
    return this.findByFirebaseUid(uid);
  }
  async createGoogleAccount(input:{uid:string;email:string;fullName:string;photoUrl:string|null}):Promise<PasswordLoginAccount>{
    const id=crypto.randomUUID();
    const now=new Date().toISOString();
    const result=await this.db.prepare('INSERT INTO "User" ("id","fullName","email","phone","role","passwordHash","isActive","updatedAt","photoUrl","firebaseUid") VALUES (?,?,?,NULL,\'USER\',\'\',1,?,?,?)').bind(id,input.fullName,input.email,now,input.photoUrl,input.uid).run();
    if(!result.success||result.meta.changes!==1)throw new Error('Could not create Google-linked account');
    const row=await this.db.prepare('SELECT "id","fullName","email","phone","role","passwordHash","isActive","photoUrl","deletedAt" FROM "User" WHERE "id"=?').bind(id).first<any>();
    if(!row)throw new Error('Created Google account could not be reloaded');
    return this.map(row);
  }
  createSession(account:PasswordLoginAccount):Promise<PasswordLoginSession>{return this.sessions.createSession(account);}
}
