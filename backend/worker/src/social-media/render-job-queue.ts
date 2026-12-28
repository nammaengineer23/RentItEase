export interface ReelRenderJobPrincipal { id: string; role: string }
export interface ReelRenderJobInput { propertyId: string; sourceVideoAssetId: string; idempotencyKey?: string }
export interface ReelRenderJobRecord {
  id: string; propertyId: string; ownerId: string; sourceVideoAssetId: string;
  consentVersion: string; idempotencyKey: string; status: string; createdAt: string;
}
export interface ReelRenderJobStore {
  enqueue(input: { id: string; propertyId: string; ownerId: string; sourceVideoAssetId: string; consentVersion: string; idempotencyKey: string; now: string }): Promise<ReelRenderJobRecord | null>;
  findByIdempotencyKey(key: string, ownerId: string): Promise<ReelRenderJobRecord | null>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export async function enqueueOwnerReelRenderJob(
  principal: ReelRenderJobPrincipal,
  input: unknown,
  store: ReelRenderJobStore,
  now = new Date(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (principal.role !== 'OWNER') return { status: 403, body: { status: 'forbidden' } };
  if (!isRecord(input) || Object.keys(input).some(key => !['propertyId','sourceVideoAssetId','idempotencyKey'].includes(key))) {
    return { status: 400, body: { status: 'invalid_request' } };
  }
  const { propertyId, sourceVideoAssetId, idempotencyKey } = input;
  if (typeof propertyId !== 'string' || propertyId.length < 1 || propertyId.length > 128 ||
      typeof sourceVideoAssetId !== 'string' || sourceVideoAssetId.length < 1 || sourceVideoAssetId.length > 128 ||
      (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 128))) {
    return { status: 400, body: { status: 'invalid_request' } };
  }
  const key = (idempotencyKey as string | undefined) ?? crypto.randomUUID();
  const existing = await store.findByIdempotencyKey(key, principal.id);
  if (existing) return { status: 200, body: { status: 'ok', job: existing, deduplicated: true } };
  const job = await store.enqueue({
    id: crypto.randomUUID(), propertyId, ownerId: principal.id,
    sourceVideoAssetId, consentVersion: '1.0', idempotencyKey: key, now: now.toISOString(),
  });
  if (!job) return { status: 409, body: { status: 'not_eligible', message: 'An owned original video and active marketing consent are required.' } };
  return { status: 202, body: { status: 'accepted', job, deduplicated: false } };
}

export interface RenderJobD1Statement {
  bind(...values: unknown[]): RenderJobD1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
export interface RenderJobD1Database {
  prepare(sql: string): RenderJobD1Statement;
  batch<T = unknown>(statements: RenderJobD1Statement[]): Promise<Array<{ success: boolean; meta: { changes: number }; results?: T[] }>>;
}

export function createReelRenderJobD1Store(db: RenderJobD1Database): ReelRenderJobStore {
  return {
    enqueue: async input => {
      try {
        await db.prepare(`INSERT INTO "PropertyReelRenderJob"
          ("id","propertyId","ownerId","sourceVideoAssetId","consentVersion","idempotencyKey","status","attempts","maxAttempts","availableAt","createdAt","updatedAt")
          SELECT ?,p."id",p."ownerId",v."id",? ,?,'PENDING',0,3,?,?,?
          FROM "Property" p
          JOIN "PropertyOriginalVideoAsset" v ON v."propertyId"=p."id" AND v."ownerId"=p."ownerId" AND v."id"=? AND v."status"='AVAILABLE'
          JOIN "SocialMarketingConsent" c ON c."propertyId"=p."id" AND c."ownerId"=p."ownerId"
            AND c."approved"=1 AND c."revokedAt" IS NULL AND c."consentVersion"=?
          JOIN "User" u ON u."id"=p."ownerId" AND u."isActive"=1 AND u."deletedAt" IS NULL
          WHERE p."id"=? AND p."ownerId"=?`)
          .bind(input.id,input.consentVersion,input.idempotencyKey,input.now,input.now,input.now,
            input.sourceVideoAssetId,input.consentVersion,input.propertyId,input.ownerId).run();
      } catch (error) {
        const raced = await db.prepare('SELECT "id","propertyId","ownerId","sourceVideoAssetId","consentVersion","idempotencyKey","status","createdAt" FROM "PropertyReelRenderJob" WHERE "idempotencyKey"=? AND "ownerId"=?')
          .bind(input.idempotencyKey,input.ownerId).first<ReelRenderJobRecord>();
        if (!raced) throw error;
      }
      return db.prepare('SELECT "id","propertyId","ownerId","sourceVideoAssetId","consentVersion","idempotencyKey","status","createdAt" FROM "PropertyReelRenderJob" WHERE "idempotencyKey"=? AND "ownerId"=?')
        .bind(input.idempotencyKey,input.ownerId).first<ReelRenderJobRecord>();
    },
    findByIdempotencyKey: (key, ownerId) =>
      db.prepare('SELECT "id","propertyId","ownerId","sourceVideoAssetId","consentVersion","idempotencyKey","status","createdAt" FROM "PropertyReelRenderJob" WHERE "idempotencyKey"=? AND "ownerId"=?')
        .bind(key,ownerId).first<ReelRenderJobRecord>(),
  };
}


export interface ReelRenderJobClaim {
  id: string; propertyId: string; ownerId: string; sourceVideoAssetId: string;
  consentVersion: string; attempts: number; maxAttempts: number;
  leaseToken: string; leaseExpiresAt: string;
}
export interface ReelRenderJobClaimStore {
  claimNext(input: { leaseToken: string; now: string; leaseExpiresAt: string }): Promise<ReelRenderJobClaim | null>;
}

export async function claimNextEligibleReelRenderJob(
  store: ReelRenderJobClaimStore,
  now = new Date(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  const nowIso = now.toISOString();
  const leaseExpiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
  const job = await store.claimNext({ leaseToken: crypto.randomUUID(), now: nowIso, leaseExpiresAt });
  if (!job) return { status: 204, body: { status: 'empty' } };
  return { status: 200, body: { status: 'claimed', job } };
}

export function createReelRenderJobClaimD1Store(db: RenderJobD1Database): ReelRenderJobClaimStore {
  return {
    claimNext: async input => {
      // Invalidated jobs cannot be handed to the renderer. A leased job is only
      // cancelled after its lease expires; completion also rechecks consent.
      await db.prepare(`UPDATE "PropertyReelRenderJob" AS j
        SET "status"='CANCELLED',"leaseToken"=NULL,"leaseExpiresAt"=NULL,"updatedAt"=?
        WHERE (j."status" IN ('PENDING','RETRY') OR (j."status"='PROCESSING' AND j."leaseExpiresAt"<=?))
          AND NOT EXISTS (
            SELECT 1 FROM "Property" p
            JOIN "User" u ON u."id"=p."ownerId" AND u."isActive"=1 AND u."deletedAt" IS NULL
            JOIN "PropertyOriginalVideoAsset" v ON v."id"=j."sourceVideoAssetId"
              AND v."propertyId"=p."id" AND v."ownerId"=p."ownerId" AND v."status"='AVAILABLE'
            JOIN "SocialMarketingConsent" c ON c."propertyId"=p."id" AND c."ownerId"=p."ownerId"
              AND c."approved"=1 AND c."revokedAt" IS NULL AND c."consentVersion"=j."consentVersion"
            WHERE p."id"=j."propertyId" AND p."ownerId"=j."ownerId"
          )`).bind(input.now,input.now).run();

      await db.prepare(`UPDATE "PropertyReelRenderJob"
        SET "status"='FAILED',"leaseToken"=NULL,"leaseExpiresAt"=NULL,
            "lastErrorCode"='LEASE_EXHAUSTED',"updatedAt"=?
        WHERE "status"='PROCESSING' AND "leaseExpiresAt"<=? AND "attempts">="maxAttempts"`)
        .bind(input.now,input.now).run();

      return db.prepare(`UPDATE "PropertyReelRenderJob"
        SET "status"='PROCESSING',"attempts"="attempts"+1,
            "leaseToken"=?,"leaseExpiresAt"=?,"updatedAt"=?
        WHERE "id"=(
          SELECT j."id" FROM "PropertyReelRenderJob" j
          JOIN "Property" p ON p."id"=j."propertyId" AND p."ownerId"=j."ownerId"
          JOIN "User" u ON u."id"=p."ownerId" AND u."isActive"=1 AND u."deletedAt" IS NULL
          JOIN "PropertyOriginalVideoAsset" v ON v."id"=j."sourceVideoAssetId"
            AND v."propertyId"=p."id" AND v."ownerId"=p."ownerId" AND v."status"='AVAILABLE'
          JOIN "SocialMarketingConsent" c ON c."propertyId"=p."id" AND c."ownerId"=p."ownerId"
            AND c."approved"=1 AND c."revokedAt" IS NULL AND c."consentVersion"=j."consentVersion"
          WHERE j."attempts"<j."maxAttempts"
            AND ((j."status" IN ('PENDING','RETRY') AND j."availableAt"<=?)
              OR (j."status"='PROCESSING' AND j."leaseExpiresAt"<=?))
          ORDER BY j."availableAt" ASC,j."createdAt" ASC
          LIMIT 1
        )
        AND "attempts"<"maxAttempts"
        AND (("status" IN ('PENDING','RETRY') AND "availableAt"<=?)
          OR ("status"='PROCESSING' AND "leaseExpiresAt"<=?))
        RETURNING "id","propertyId","ownerId","sourceVideoAssetId","consentVersion",
          "attempts","maxAttempts","leaseToken","leaseExpiresAt"`)
        .bind(input.leaseToken,input.leaseExpiresAt,input.now,input.now,input.now,input.now,input.now)
        .first<ReelRenderJobClaim>();
    },
  };
}


export interface ReelRenderJobCompletionStore {
  complete(input: {
    jobId:string; leaseToken:string; now:string; reelId:string; objectKey:string;
    contentType:string; byteSize:number;
  }): Promise<boolean>;
  isOutputReferenced?(objectKey:string):Promise<boolean>;
  fail(input:{
    jobId:string; leaseToken:string; now:string; errorCode:string;
  }): Promise<'RETRY'|'FAILED'|'CANCELLED'|null>;
}
const SAFE_RENDER_ERROR_CODES = new Set([
  'RENDER_FAILED','SOURCE_UNAVAILABLE','OUTPUT_INVALID','OUTPUT_TOO_LARGE',
  'RENDER_TIMEOUT','RENDERER_UNAVAILABLE','LEASE_EXPIRED',
]);
export async function completeLeasedReelRenderJob(
  store:ReelRenderJobCompletionStore,
  input:{jobId:string;leaseToken:string;objectKey:string;contentType:string;byteSize:number},
  now=new Date(),
):Promise<{status:number;body:Record<string,unknown>}> {
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(input.jobId) ||
     !/^[A-Za-z0-9_-]{24,128}$/.test(input.leaseToken) ||
     typeof input.objectKey!=='string' || input.objectKey.length>512 ||
     input.objectKey.includes('..') || input.objectKey.startsWith('/') ||
     !input.objectKey.startsWith('properties/') || !input.objectKey.includes('/generated-reels/') ||
     !['video/mp4','video/quicktime','video/x-m4v'].includes(input.contentType) ||
     !Number.isSafeInteger(input.byteSize) || input.byteSize<1 || input.byteSize>500*1024*1024) {
    return {status:400,body:{status:'invalid_output'}};
  }
  const completed=await store.complete({...input,reelId:crypto.randomUUID(),now:now.toISOString()});
  return completed
    ? {status:200,body:{status:'completed'}}
    : {status:409,body:{status:'lease_lost_or_consent_inactive'}};
}
export async function failLeasedReelRenderJob(
  store:ReelRenderJobCompletionStore,
  input:{jobId:string;leaseToken:string;errorCode:string},
  now=new Date(),
):Promise<{status:number;body:Record<string,unknown>}> {
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(input.jobId) ||
     !/^[A-Za-z0-9_-]{24,128}$/.test(input.leaseToken) ||
     !SAFE_RENDER_ERROR_CODES.has(input.errorCode)) {
    return {status:400,body:{status:'invalid_failure'}};
  }
  const nowIso=now.toISOString();
  const result=await store.fail({...input,now:nowIso});
  if(!result)return {status:409,body:{status:'lease_lost'}};
  return {status:200,body:{status:result.toLowerCase()}};
}

export function createReelRenderJobCompletionD1Store(db:RenderJobD1Database):ReelRenderJobCompletionStore {
 return {
  complete:async input=>{
    if(!/^[A-Za-z0-9_-]{1,64}$/.test(input.objectKey.split('/')[1]??''))return false;
    const statements=[
      db.prepare(`INSERT INTO "PropertyGeneratedReel"
        ("id","propertyId","ownerId","objectKey","contentType","byteSize","status","createdAt","updatedAt")
        SELECT ?,j."propertyId",j."ownerId",?,?,?,'AVAILABLE',?,?
        FROM "PropertyReelRenderJob" j
        JOIN "Property" p ON p."id"=j."propertyId" AND p."ownerId"=j."ownerId"
        JOIN "User" u ON u."id"=p."ownerId" AND u."isActive"=1 AND u."deletedAt" IS NULL
        JOIN "PropertyOriginalVideoAsset" v ON v."id"=j."sourceVideoAssetId"
          AND v."propertyId"=p."id" AND v."ownerId"=p."ownerId" AND v."status"='AVAILABLE'
        JOIN "SocialMarketingConsent" c ON c."propertyId"=p."id" AND c."ownerId"=p."ownerId"
          AND c."approved"=1 AND c."revokedAt" IS NULL AND c."consentVersion"=j."consentVersion"
        WHERE j."id"=? AND j."status"='PROCESSING' AND j."leaseToken"=?
          AND j."leaseExpiresAt">? AND j."attempts"<=j."maxAttempts"
          AND j."propertyId"=? AND substr(?,1,length('properties/'||j."propertyId"||'/generated-reels/'))='properties/'||j."propertyId"||'/generated-reels/'`)
        .bind(input.reelId,input.objectKey,input.contentType,input.byteSize,input.now,input.now,input.jobId,input.leaseToken,input.now,input.objectKey.split('/')[1],input.objectKey),
      db.prepare(`UPDATE "PropertyReelRenderJob"
        SET "status"='COMPLETED',"outputGeneratedReelId"=?,"leaseToken"=NULL,
            "leaseExpiresAt"=NULL,"lastErrorCode"=NULL,"updatedAt"=?
        WHERE "id"=? AND "status"='PROCESSING' AND "leaseToken"=? AND "leaseExpiresAt">?
          AND EXISTS (SELECT 1 FROM "PropertyGeneratedReel" r WHERE r."id"=? AND r."propertyId"="PropertyReelRenderJob"."propertyId")`)
        .bind(input.reelId,input.now,input.jobId,input.leaseToken,input.now,input.reelId),
    ];
    try {
      const results=await db.batch(statements);
      const inserted=(results[0]?.meta.changes??0)===1;
      const completed=(results[1]?.meta.changes??0)===1;
      if(!completed) {
        // D1 batches do not roll back when a conditional UPDATE affects zero
        // rows. Always attempt compensation after a lost completion CAS:
        // this is safe even when the INSERT affected zero rows, and avoids
        // depending on adapter-specific reporting of INSERT changes.
        // Preserve the reel if another durable job reference exists.
        await db.prepare(`DELETE FROM "PropertyGeneratedReel"
          WHERE "id"=? AND NOT EXISTS (
            SELECT 1 FROM "PropertyReelRenderJob"
            WHERE "outputGeneratedReelId"="PropertyGeneratedReel"."id"
          )`).bind(input.reelId).run();
      }
      return inserted && completed;
    } catch { return false; }
  },
  fail:async input=>{
    const result=await db.prepare(`UPDATE "PropertyReelRenderJob"
      SET "status"=CASE
          WHEN NOT EXISTS (
            SELECT 1 FROM "SocialMarketingConsent" c
            WHERE c."propertyId"="PropertyReelRenderJob"."propertyId"
              AND c."ownerId"="PropertyReelRenderJob"."ownerId"
              AND c."approved"=1 AND c."revokedAt" IS NULL
              AND c."consentVersion"="PropertyReelRenderJob"."consentVersion"
          ) THEN 'CANCELLED'
          WHEN "attempts">="maxAttempts" THEN 'FAILED'
          ELSE 'RETRY' END,
        "availableAt"=CASE WHEN "attempts"<"maxAttempts" THEN strftime('%Y-%m-%dT%H:%M:%fZ', ?, '+' || min(3600,30 * (1 << max(0,"attempts"-1))) || ' seconds') ELSE "availableAt" END,
        "lastErrorCode"=?,"leaseToken"=NULL,"leaseExpiresAt"=NULL,"updatedAt"=?
      WHERE "id"=? AND "status"='PROCESSING' AND "leaseToken"=? AND "leaseExpiresAt">?
      RETURNING "status"`)
      .bind(input.now,input.errorCode,input.now,input.jobId,input.leaseToken,input.now)
      .first<{status:'RETRY'|'FAILED'|'CANCELLED'}>();
    return result?.status??null;
  },
  isOutputReferenced:async objectKey=>Boolean(await db.prepare('SELECT 1 AS "present" FROM "PropertyGeneratedReel" WHERE "objectKey"=? LIMIT 1').bind(objectKey).first<{present:number}>()),
 };
}
