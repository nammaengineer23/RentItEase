import type { CreateD1NotificationInput } from '../notifications/d1-notification-outbox';
import type { PropertyVisitsStore } from './property-visits-route';
type PrismaVisitsClient = {
 property: {findFirst(args:unknown):Promise<any>};
 propertyVisit: {
  count(args:unknown):Promise<number>;
  findFirst(args:unknown):Promise<any>;
  create(args:unknown):Promise<any>;
  findMany(args:unknown):Promise<any[]>;
  findUnique(args:unknown):Promise<any>;
  updateMany(args:unknown):Promise<{count:number}>;
  deleteMany(args:unknown):Promise<{count:number}>;
 };
};
const includeVisit={property:{include:{owner:{select:{id:true,fullName:true,email:true,phone:true}},images:{where:{isPrimary:true},orderBy:{displayOrder:'asc'}}}},tenant:{select:{id:true,fullName:true,email:true,phone:true}}};
export class D1PropertyVisitsRepository implements PropertyVisitsStore {
 constructor(private readonly prisma:PrismaVisitsClient, private readonly notifyOutbox?:(input:CreateD1NotificationInput)=>Promise<unknown>){}
 async notify(input:CreateD1NotificationInput){if(this.notifyOutbox)await this.notifyOutbox(input);}
 async findBookableProperty(id:string){return this.prisma.property.findFirst({where:{id},select:{id:true,ownerId:true,transactionType:true,isVerified:true,isAvailable:true,lifecycleStatus:true}});}
 async countTenantVisitsSince(tenantId:string,since:Date){return this.prisma.propertyVisit.count({where:{tenantId,createdAt:{gte:since}}});}
 async hasActiveSlot(propertyId:string,visitDate:Date){return !!(await this.prisma.propertyVisit.findFirst({where:{propertyId,visitDate,status:{in:['PENDING','APPROVED']}},select:{id:true}}));}
 async createVisit(input:{propertyId:string;tenantId:string;visitDate:Date;notes:string|null}){return this.prisma.propertyVisit.create({data:input,include:includeVisit});}
 async listTenantVisits(tenantId:string|null){return this.prisma.propertyVisit.findMany({where:tenantId?{tenantId}:{},include:includeVisit,orderBy:{createdAt:'desc'}});}
 async listOwnerVisits(ownerId:string){return this.prisma.propertyVisit.findMany({where:{property:{ownerId}},include:includeVisit,orderBy:{createdAt:'desc'}});}
 async findVisitForParticipant(id:string){return this.prisma.propertyVisit.findUnique({where:{id},include:includeVisit});}
 async updatePendingVisit(id:string,patch:{visitDate?:Date;notes?:string|null}){const changed=await this.prisma.propertyVisit.updateMany({where:{id,status:'PENDING'},data:patch});if(changed.count!==1)return null;return this.findVisitForParticipant(id);}
 async deleteVisit(id:string){const deleted=await this.prisma.propertyVisit.deleteMany({where:{id}});return deleted.count===1;}
}
