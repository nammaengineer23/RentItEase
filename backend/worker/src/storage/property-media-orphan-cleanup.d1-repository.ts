type D1Result = { success: boolean; meta?: { changes?: number } };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<D1Result>;
};
export type PropertyMediaOrphanCleanupDatabase = {
  prepare(sql: string): D1Statement;
  /** D1 batches are transactional; expiry and durable job insertion must commit together. */
  batch(statements: D1Statement[]): Promise<D1Result[]>;
};
export type PropertyMediaOrphanCleanupJob = {
  id: string; uploadIntentId: string; propertyId: string; ownerId: string;
  mediaKind: 'IMAGE' | 'ORIGINAL_VIDEO'; objectKey: string;
  status: 'CLAIMED'; leaseOwner: string; leaseExpiresAt: string; attempts: number;
};
function validText(value: string, max = 256): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !/[\r\n]/.test(value);
}
function validTime(value: string): boolean { return Number.isFinite(Date.parse(value)); }
function validCanonicalObjectKey(job: Pick<PropertyMediaOrphanCleanupJob, 'propertyId' | 'uploadIntentId' | 'mediaKind' | 'objectKey'>): boolean {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(job.propertyId) ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(job.uploadIntentId)) return false;
  const folder = job.mediaKind === 'IMAGE' ? 'images' : 'original-videos';
  const extensions = job.mediaKind === 'IMAGE' ? 'jpg|png|webp' : 'mp4|mov|m4v';
  return new RegExp('^properties/' + job.propertyId + '/' + folder + '/' +
    job.uploadIntentId + '\\.(' + extensions + ')$').test(job.objectKey);
}
function oneChange(result: D1Result): boolean {
  return result.success === true && result.meta?.changes === 1;
}

/**
 * D1-only state machine. This module never calls R2. The caller may delete an object
 * only after claimNext() returns a lease and isStillUnreferenced() returns true.
 */
export function createPropertyMediaOrphanCleanupD1Repository(db: PropertyMediaOrphanCleanupDatabase) {
  return {
    async enqueueExpired(input: { now: string; graceCutoff: string; limit?: number }): Promise<number> {
      if (!validTime(input.now) || !validTime(input.graceCutoff) ||
          Date.parse(input.graceCutoff) > Date.parse(input.now)) return 0;
      const limit = Number.isInteger(input.limit) ? Math.min(100, Math.max(1, input.limit!)) : 25;
      const expire = db.prepare(`UPDATE "PropertyMediaUploadIntent"
        SET "status"='EXPIRED'
        WHERE "id" IN (
          SELECT i."id" FROM "PropertyMediaUploadIntent" i
          WHERE i."status"='PENDING' AND julianday(i."expiresAt")<=julianday(?)
            AND julianday(i."createdAt")<=julianday(?)
            AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey"=i."objectKey")
            AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey"=i."objectKey")
            AND NOT EXISTS (SELECT 1 FROM "PropertyMediaOrphanCleanupJob" j WHERE j."uploadIntentId"=i."id")
          ORDER BY i."expiresAt" ASC LIMIT ?
        ) AND "status"='PENDING'`).bind(input.now, input.graceCutoff, limit);
      const enqueue = db.prepare(`INSERT OR IGNORE INTO "PropertyMediaOrphanCleanupJob"
        ("id","uploadIntentId","propertyId","ownerId","mediaKind","objectKey","status","availableAt","updatedAt")
        SELECT lower(hex(randomblob(16))), i."id", i."propertyId", i."ownerId", i."mediaKind",
          i."objectKey", 'PENDING', ?, ?
        FROM "PropertyMediaUploadIntent" i
        WHERE i."status"='EXPIRED' AND julianday(i."expiresAt")<=julianday(?) AND julianday(i."createdAt")<=julianday(?)
          AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey"=i."objectKey")
          AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey"=i."objectKey")
          AND NOT EXISTS (SELECT 1 FROM "PropertyMediaOrphanCleanupJob" j WHERE j."uploadIntentId"=i."id")
        ORDER BY i."expiresAt" ASC LIMIT ?`).bind(input.now, input.now, input.now, input.graceCutoff, limit);
      const results = await db.batch([expire, enqueue]);
      if (results.length !== 2 || results.some((result) => result.success !== true)) {
        throw new Error('Could not atomically enqueue expired property-media uploads.');
      }
      return results[1].meta?.changes ?? 0;
    },

    async claimNext(input: { workerId: string; now: string; leaseExpiresAt: string }): Promise<PropertyMediaOrphanCleanupJob | null> {
      if (!validText(input.workerId, 128) || !validTime(input.now) ||
          !validTime(input.leaseExpiresAt) || Date.parse(input.leaseExpiresAt) <= Date.parse(input.now)) return null;
      const candidate = await db.prepare(`SELECT "id" FROM "PropertyMediaOrphanCleanupJob"
        WHERE ("status" IN ('PENDING','RETRY') AND julianday("availableAt")<=julianday(?))
          OR ("status"='CLAIMED' AND julianday("leaseExpiresAt")<=julianday(?))
        ORDER BY julianday("availableAt") ASC, julianday("createdAt") ASC LIMIT 1`)
        .bind(input.now, input.now).first<{ id: string }>();
      if (!candidate?.id) return null;
      const claimed = await db.prepare(`UPDATE "PropertyMediaOrphanCleanupJob"
        SET "status"='CLAIMED', "leaseOwner"=?, "leaseExpiresAt"=?,
          "attempts"="attempts"+1, "updatedAt"=?
        WHERE "id"=? AND (
          ("status" IN ('PENDING','RETRY') AND julianday("availableAt")<=julianday(?))
          OR ("status"='CLAIMED' AND julianday("leaseExpiresAt")<=julianday(?))
        )`).bind(input.workerId, input.leaseExpiresAt, input.now,
          candidate.id, input.now, input.now).run();
      if (!oneChange(claimed)) return null;
      return db.prepare(`SELECT "id","uploadIntentId","propertyId","ownerId","mediaKind",
          "objectKey","status","leaseOwner","leaseExpiresAt","attempts"
        FROM "PropertyMediaOrphanCleanupJob"
        WHERE "id"=? AND "status"='CLAIMED' AND "leaseOwner"=? AND "leaseExpiresAt"=?`)
        .bind(candidate.id, input.workerId, input.leaseExpiresAt)
        .first<PropertyMediaOrphanCleanupJob>();
    },

    async isStillUnreferenced(input: { job: PropertyMediaOrphanCleanupJob; now: string }): Promise<boolean> {
      const job = input.job;
      if (!validText(job.id) || !validText(job.uploadIntentId) || !validText(job.objectKey, 1024) ||
          !validText(job.leaseOwner, 128) || !validCanonicalObjectKey(job) || !validTime(job.leaseExpiresAt) ||
          !validTime(input.now) || Date.parse(job.leaseExpiresAt) <= Date.parse(input.now)) return false;
      const row = await db.prepare(`SELECT j."id"
        FROM "PropertyMediaOrphanCleanupJob" j
        LEFT JOIN "PropertyMediaUploadIntent" i ON i."id"=j."uploadIntentId"
        WHERE j."id"=? AND j."uploadIntentId"=? AND j."objectKey"=?
          AND j."propertyId"=? AND j."ownerId"=? AND j."mediaKind"=?
          AND j."status"='CLAIMED' AND j."leaseOwner"=? AND julianday(j."leaseExpiresAt")>julianday(?)
          AND (
            (i."id" IS NOT NULL AND i."status"='EXPIRED' AND i."objectKey"=j."objectKey"
              AND i."propertyId"=j."propertyId" AND i."ownerId"=j."ownerId"
              AND i."mediaKind"=j."mediaKind")
            OR (i."id" IS NULL AND NOT EXISTS (
              SELECT 1 FROM "Property" p0 WHERE p0."id"=j."propertyId"
            ))
          )
          AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey"=j."objectKey")
          AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey"=j."objectKey")`)
        .bind(job.id, job.uploadIntentId, job.objectKey, job.propertyId, job.ownerId,
          job.mediaKind, job.leaseOwner, input.now).first<{ id: string }>();
      return row?.id === job.id;
    },

    async markCompleted(input: { jobId: string; workerId: string; leaseExpiresAt: string; now: string }): Promise<boolean> {
      if (!validText(input.jobId) || !validText(input.workerId, 128) || !validTime(input.leaseExpiresAt) || !validTime(input.now)) return false;
      const result = await db.prepare(`UPDATE "PropertyMediaOrphanCleanupJob"
        SET "status"='COMPLETED', "leaseOwner"=NULL, "leaseExpiresAt"=NULL,
          "completedAt"=?, "updatedAt"=?, "lastErrorCode"=NULL
        WHERE "id"=? AND "status"='CLAIMED' AND "leaseOwner"=? AND "leaseExpiresAt"=? AND julianday("leaseExpiresAt")>julianday(?)`)
        .bind(input.now, input.now, input.jobId, input.workerId, input.leaseExpiresAt, input.now).run();
      return oneChange(result);
    },

    async scheduleRetry(input: {
      jobId: string; workerId: string; leaseExpiresAt: string; now: string; availableAt: string; errorCode: string;
    }): Promise<boolean> {
      if (!validText(input.jobId) || !validText(input.workerId, 128) ||
          !validTime(input.leaseExpiresAt) || !validTime(input.now) || !validTime(input.availableAt) ||
          !/^[A-Z0-9_]{1,64}$/.test(input.errorCode)) return false;
      const result = await db.prepare(`UPDATE "PropertyMediaOrphanCleanupJob"
        SET "status"='RETRY', "leaseOwner"=NULL, "leaseExpiresAt"=NULL,
          "availableAt"=?, "lastErrorCode"=?, "updatedAt"=?
        WHERE "id"=? AND "status"='CLAIMED' AND "leaseOwner"=? AND "leaseExpiresAt"=? AND "leaseExpiresAt">?`)
        .bind(input.availableAt, input.errorCode, input.now, input.jobId, input.workerId, input.leaseExpiresAt, input.now).run();
      return oneChange(result);
    },
  };
}
).test(job.objectKey);
}
function oneChange(result: D1Result): boolean {
  return result.success === true && result.meta?.changes === 1;
}

/**
 * D1-only state machine. This module never calls R2. The caller may delete an object
 * only after claimNext() returns a lease and isStillUnreferenced() returns true.
 */
export function createPropertyMediaOrphanCleanupD1Repository(db: PropertyMediaOrphanCleanupDatabase) {
  return {
    async enqueueExpired(input: { now: string; graceCutoff: string; limit?: number }): Promise<number> {
      if (!validTime(input.now) || !validTime(input.graceCutoff) ||
          Date.parse(input.graceCutoff) > Date.parse(input.now)) return 0;
      const limit = Number.isInteger(input.limit) ? Math.min(100, Math.max(1, input.limit!)) : 25;
      const expire = db.prepare(`UPDATE "PropertyMediaUploadIntent"
        SET "status"='EXPIRED'
        WHERE "id" IN (
          SELECT i."id" FROM "PropertyMediaUploadIntent" i
          WHERE i."status"='PENDING' AND julianday(i."expiresAt")<=julianday(?)
            AND julianday(i."createdAt")<=julianday(?)
            AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey"=i."objectKey")
            AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey"=i."objectKey")
            AND NOT EXISTS (SELECT 1 FROM "PropertyMediaOrphanCleanupJob" j WHERE j."uploadIntentId"=i."id")
          ORDER BY i."expiresAt" ASC LIMIT ?
        ) AND "status"='PENDING'`).bind(input.now, input.graceCutoff, limit);
      const enqueue = db.prepare(`INSERT OR IGNORE INTO "PropertyMediaOrphanCleanupJob"
        ("id","uploadIntentId","propertyId","ownerId","mediaKind","objectKey","status","availableAt","updatedAt")
        SELECT lower(hex(randomblob(16))), i."id", i."propertyId", i."ownerId", i."mediaKind",
          i."objectKey", 'PENDING', ?, ?
        FROM "PropertyMediaUploadIntent" i
        WHERE i."status"='EXPIRED' AND julianday(i."expiresAt")<=julianday(?) AND julianday(i."createdAt")<=julianday(?)
          AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey"=i."objectKey")
          AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey"=i."objectKey")
          AND NOT EXISTS (SELECT 1 FROM "PropertyMediaOrphanCleanupJob" j WHERE j."uploadIntentId"=i."id")
        ORDER BY i."expiresAt" ASC LIMIT ?`).bind(input.now, input.now, input.now, input.graceCutoff, limit);
      const results = await db.batch([expire, enqueue]);
      if (results.length !== 2 || results.some((result) => result.success !== true)) {
        throw new Error('Could not atomically enqueue expired property-media uploads.');
      }
      return results[1].meta?.changes ?? 0;
    },

    async claimNext(input: { workerId: string; now: string; leaseExpiresAt: string }): Promise<PropertyMediaOrphanCleanupJob | null> {
      if (!validText(input.workerId, 128) || !validTime(input.now) ||
          !validTime(input.leaseExpiresAt) || Date.parse(input.leaseExpiresAt) <= Date.parse(input.now)) return null;
      const candidate = await db.prepare(`SELECT "id" FROM "PropertyMediaOrphanCleanupJob"
        WHERE ("status" IN ('PENDING','RETRY') AND julianday("availableAt")<=julianday(?))
          OR ("status"='CLAIMED' AND julianday("leaseExpiresAt")<=julianday(?))
        ORDER BY julianday("availableAt") ASC, julianday("createdAt") ASC LIMIT 1`)
        .bind(input.now, input.now).first<{ id: string }>();
      if (!candidate?.id) return null;
      const claimed = await db.prepare(`UPDATE "PropertyMediaOrphanCleanupJob"
        SET "status"='CLAIMED', "leaseOwner"=?, "leaseExpiresAt"=?,
          "attempts"="attempts"+1, "updatedAt"=?
        WHERE "id"=? AND (
          ("status" IN ('PENDING','RETRY') AND julianday("availableAt")<=julianday(?))
          OR ("status"='CLAIMED' AND julianday("leaseExpiresAt")<=julianday(?))
        )`).bind(input.workerId, input.leaseExpiresAt, input.now,
          candidate.id, input.now, input.now).run();
      if (!oneChange(claimed)) return null;
      return db.prepare(`SELECT "id","uploadIntentId","propertyId","ownerId","mediaKind",
          "objectKey","status","leaseOwner","leaseExpiresAt","attempts"
        FROM "PropertyMediaOrphanCleanupJob"
        WHERE "id"=? AND "status"='CLAIMED' AND "leaseOwner"=? AND "leaseExpiresAt"=?`)
        .bind(candidate.id, input.workerId, input.leaseExpiresAt)
        .first<PropertyMediaOrphanCleanupJob>();
    },

    async isStillUnreferenced(input: { job: PropertyMediaOrphanCleanupJob; now: string }): Promise<boolean> {
      const job = input.job;
      if (!validText(job.id) || !validText(job.uploadIntentId) || !validText(job.objectKey, 1024) ||
          !validText(job.leaseOwner, 128) || !validTime(job.leaseExpiresAt) ||
          !validTime(input.now) || Date.parse(job.leaseExpiresAt) <= Date.parse(input.now)) return false;
      const row = await db.prepare(`SELECT j."id"
        FROM "PropertyMediaOrphanCleanupJob" j
        LEFT JOIN "PropertyMediaUploadIntent" i ON i."id"=j."uploadIntentId"
        WHERE j."id"=? AND j."uploadIntentId"=? AND j."objectKey"=?
          AND j."propertyId"=? AND j."ownerId"=? AND j."mediaKind"=?
          AND j."status"='CLAIMED' AND j."leaseOwner"=? AND julianday(j."leaseExpiresAt")>julianday(?)
          AND (
            (i."id" IS NOT NULL AND i."status"='EXPIRED' AND i."objectKey"=j."objectKey"
              AND i."propertyId"=j."propertyId" AND i."ownerId"=j."ownerId"
              AND i."mediaKind"=j."mediaKind")
            OR (i."id" IS NULL AND NOT EXISTS (
              SELECT 1 FROM "Property" p0 WHERE p0."id"=j."propertyId"
            ))
          )
          AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey"=j."objectKey")
          AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey"=j."objectKey")`)
        .bind(job.id, job.uploadIntentId, job.objectKey, job.propertyId, job.ownerId,
          job.mediaKind, job.leaseOwner, input.now).first<{ id: string }>();
      return row?.id === job.id;
    },

    async markCompleted(input: { jobId: string; workerId: string; leaseExpiresAt: string; now: string }): Promise<boolean> {
      if (!validText(input.jobId) || !validText(input.workerId, 128) || !validTime(input.leaseExpiresAt) || !validTime(input.now)) return false;
      const result = await db.prepare(`UPDATE "PropertyMediaOrphanCleanupJob"
        SET "status"='COMPLETED', "leaseOwner"=NULL, "leaseExpiresAt"=NULL,
          "completedAt"=?, "updatedAt"=?, "lastErrorCode"=NULL
        WHERE "id"=? AND "status"='CLAIMED' AND "leaseOwner"=? AND "leaseExpiresAt"=? AND julianday("leaseExpiresAt")>julianday(?)`)
        .bind(input.now, input.now, input.jobId, input.workerId, input.leaseExpiresAt, input.now).run();
      return oneChange(result);
    },

    async scheduleRetry(input: {
      jobId: string; workerId: string; leaseExpiresAt: string; now: string; availableAt: string; errorCode: string;
    }): Promise<boolean> {
      if (!validText(input.jobId) || !validText(input.workerId, 128) ||
          !validTime(input.leaseExpiresAt) || !validTime(input.now) || !validTime(input.availableAt) ||
          !/^[A-Z0-9_]{1,64}$/.test(input.errorCode)) return false;
      const result = await db.prepare(`UPDATE "PropertyMediaOrphanCleanupJob"
        SET "status"='RETRY', "leaseOwner"=NULL, "leaseExpiresAt"=NULL,
          "availableAt"=?, "lastErrorCode"=?, "updatedAt"=?
        WHERE "id"=? AND "status"='CLAIMED' AND "leaseOwner"=? AND "leaseExpiresAt"=? AND "leaseExpiresAt">?`)
        .bind(input.availableAt, input.errorCode, input.now, input.jobId, input.workerId, input.leaseExpiresAt, input.now).run();
      return oneChange(result);
    },
  };
}
