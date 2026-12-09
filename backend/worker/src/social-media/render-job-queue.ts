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
