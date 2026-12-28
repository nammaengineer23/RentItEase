export interface PropertyMediaMultipartD1Statement {
  bind(...values: unknown[]): PropertyMediaMultipartD1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}
export interface PropertyMediaMultipartD1Database {
  prepare(sql: string): PropertyMediaMultipartD1Statement;
  batch(statements: PropertyMediaMultipartD1Statement[]): Promise<Array<{ success: boolean; meta?: { changes?: number } }>>;
}

export type PropertyMediaMultipartStatus =
  | 'UPLOADING' | 'COMPLETING' | 'COMPLETED' | 'ABORTING' | 'ABORTED' | 'EXPIRED' | 'FAILED';

export interface PropertyMediaMultipartSession {
  id: string;
  uploadIntentId: string;
  r2UploadId: string;
  propertyId: string;
  ownerId: string;
  mediaKind: 'IMAGE' | 'ORIGINAL_VIDEO' | 'GENERATED_REEL';
  objectKey: string;
  contentType: string;
  partSize: number;
  maxBytes: number;
  expectedBytes: number;
  expectedPartCount: number;
  status: PropertyMediaMultipartStatus;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  abortedAt: string | null;
  attempts: number;
  nextAttemptAt: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  lastErrorCode: string | null;
  recoveryAction: 'COMPLETE' | 'ABORT' | null;
}

const SESSION_COLUMNS = '"id","uploadIntentId","r2UploadId","propertyId","ownerId","mediaKind","objectKey","contentType","partSize","maxBytes","expectedBytes","expectedPartCount","status","expiresAt","createdAt","updatedAt","completedAt","abortedAt","attempts","nextAttemptAt","leaseOwner","leaseExpiresAt","lastErrorCode","recoveryAction"';

function assertIso(value: string, field: string): void {
  if (!Number.isFinite(Date.parse(value))) throw new Error(`Invalid multipart session ${field}`);
}
function assertPositiveInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid multipart session ${field}`);
}

export function createPropertyMediaMultipartD1Repository(db: PropertyMediaMultipartD1Database) {
  return {
    async create(input: {
      id: string; uploadIntentId: string; r2UploadId: string; propertyId: string; ownerId: string;
      mediaKind: PropertyMediaMultipartSession['mediaKind']; objectKey: string; contentType: string;
      partSize: number; maxBytes: number; expectedBytes: number; expectedPartCount: number; expiresAt: string; now: string;
    }): Promise<void> {
      if (!input.id || !input.uploadIntentId || !input.r2UploadId || !input.propertyId ||
          !input.ownerId || !input.objectKey || !input.contentType) throw new Error('Invalid multipart session identity');
      if (!['IMAGE', 'ORIGINAL_VIDEO', 'GENERATED_REEL'].includes(input.mediaKind)) throw new Error('Invalid multipart media kind');
      assertPositiveInteger(input.partSize, 'partSize');
      assertPositiveInteger(input.maxBytes, 'maxBytes');
      assertPositiveInteger(input.expectedBytes, 'expectedBytes');
      assertPositiveInteger(input.expectedPartCount, 'expectedPartCount');
      if (input.partSize < 5 * 1024 * 1024 || input.maxBytes > 500 * 1024 * 1024 ||
          input.expectedBytes > input.maxBytes || input.expectedBytes <= 0 ||
          input.expectedPartCount !== Math.ceil(input.expectedBytes / input.partSize) ||
          input.expectedPartCount > 10_000) throw new Error('Multipart session exceeds supported limits');
      assertIso(input.expiresAt, 'expiresAt');
      assertIso(input.now, 'now');
      const result = await db.prepare(`INSERT INTO "PropertyMediaMultipartSession"
        ("id","uploadIntentId","r2UploadId","propertyId","ownerId","mediaKind","objectKey","contentType",
         "partSize","maxBytes","expectedBytes","expectedPartCount","status","expiresAt","createdAt","updatedAt")
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'UPLOADING',?,?,?)`)
        .bind(input.id, input.uploadIntentId, input.r2UploadId, input.propertyId, input.ownerId,
          input.mediaKind, input.objectKey, input.contentType, input.partSize, input.maxBytes, input.expectedBytes,
          input.expectedPartCount, input.expiresAt, input.now, input.now).run();
      if (!result.success || result.meta?.changes !== 1) throw new Error('Multipart session was not persisted');
    },

    findOwned(sessionId: string, ownerId: string): Promise<PropertyMediaMultipartSession | null> {
      return db.prepare(`SELECT ${SESSION_COLUMNS} FROM "PropertyMediaMultipartSession" WHERE "id"=? AND "ownerId"=?`)
        .bind(sessionId, ownerId).first<PropertyMediaMultipartSession>();
    },

    findByIntent(uploadIntentId: string): Promise<PropertyMediaMultipartSession | null> {
      return db.prepare(`SELECT ${SESSION_COLUMNS} FROM "PropertyMediaMultipartSession" WHERE "uploadIntentId"=?`)
        .bind(uploadIntentId).first<PropertyMediaMultipartSession>();
    },

    /** Atomically claims one due session for completion/abort recovery. */
    async claimDue(input: { workerId: string; now: string; leaseExpiresAt: string; sessionId?: string }): Promise<PropertyMediaMultipartSession | null> {
      if (!input.workerId) throw new Error('Multipart recovery worker ID is required');
      assertIso(input.now, 'now');
      assertIso(input.leaseExpiresAt, 'leaseExpiresAt');
      const result = await db.prepare(`UPDATE "PropertyMediaMultipartSession"
        SET "leaseOwner"=?, "leaseExpiresAt"=?, "attempts"="attempts"+1, "updatedAt"=?
        WHERE "id"=(SELECT "id" FROM "PropertyMediaMultipartSession"
          WHERE ("status" IN ('COMPLETING','ABORTING') OR
            ("status"='FAILED' AND "recoveryAction" IS NOT NULL) OR
            ("status"='UPLOADING' AND julianday("expiresAt")<=julianday(?)))
            AND ("nextAttemptAt" IS NULL OR julianday("nextAttemptAt")<=julianday(?))
            AND ("leaseExpiresAt" IS NULL OR julianday("leaseExpiresAt")<=julianday(?))
            AND ("status" NOT IN ('UPLOADING','ABORTING') OR NOT EXISTS (
              SELECT 1 FROM "PropertyMediaMultipartPartClaim" p
              WHERE p."sessionId"="PropertyMediaMultipartSession"."id"
                AND julianday(p."leaseExpiresAt")>julianday(?)))
            AND (? IS NULL OR "id"=?)
          ORDER BY COALESCE("nextAttemptAt","expiresAt"),"createdAt" LIMIT 1)
        AND ("leaseExpiresAt" IS NULL OR julianday("leaseExpiresAt")<=julianday(?))
        RETURNING ${SESSION_COLUMNS}`)
        .bind(input.workerId, input.leaseExpiresAt, input.now, input.now, input.now, input.now, input.now,
          input.sessionId ?? null, input.sessionId ?? null, input.now)
        .first<PropertyMediaMultipartSession>();
      return result;
    },

    /** Converts a claimed due session into its explicit recovery operation without releasing its lease. */
    async prepareClaimedRecovery(input: {
      sessionId: string; workerId: string; now: string;
    }): Promise<PropertyMediaMultipartSession | null> {
      assertIso(input.now, 'now');
      return db.prepare(`UPDATE "PropertyMediaMultipartSession"
        SET "status"=CASE
              WHEN "status"='UPLOADING' THEN 'ABORTING'
              WHEN "status"='FAILED' AND "recoveryAction"='COMPLETE' THEN 'COMPLETING'
              WHEN "status"='FAILED' AND "recoveryAction"='ABORT' THEN 'ABORTING'
              ELSE "status" END,
            "recoveryAction"=CASE WHEN "status"='UPLOADING' THEN 'ABORT' ELSE NULL END,
            "updatedAt"=?
        WHERE "id"=? AND "leaseOwner"=? AND julianday("leaseExpiresAt")>julianday(?)
          AND ("status" IN ('COMPLETING','ABORTING') OR
            ("status"='FAILED' AND "recoveryAction" IN ('COMPLETE','ABORT')) OR
            ("status"='UPLOADING' AND julianday("expiresAt")<=julianday(?)))
        RETURNING ${SESSION_COLUMNS}`)
        .bind(input.now, input.sessionId, input.workerId, input.now, input.now)
        .first<PropertyMediaMultipartSession>();
    },

    async transition(input: {
      sessionId: string; ownerId: string; from: PropertyMediaMultipartStatus[];
      to: PropertyMediaMultipartStatus; now: string;
    }): Promise<boolean> {
      if (!input.from.length) throw new Error('Multipart transition requires source states');
      assertIso(input.now, 'now');
      const placeholders = input.from.map(() => '?').join(',');
      const result = await db.prepare(`UPDATE "PropertyMediaMultipartSession"
        SET "status"=?, "updatedAt"=?, "leaseOwner"=NULL, "leaseExpiresAt"=NULL,
            "recoveryAction"=CASE WHEN "status"='FAILED' THEN NULL ELSE "recoveryAction" END
        WHERE "id"=? AND "ownerId"=? AND "status" IN (${placeholders})`)
        .bind(input.to, input.now, input.sessionId, input.ownerId, ...input.from).run();
      return result.success && result.meta?.changes === 1;
    },

    async claimPart(input: {
      sessionId: string; ownerId: string; partNumber: number; claimOwner: string;
      now: string; leaseExpiresAt: string;
    }): Promise<boolean> {
      assertPositiveInteger(input.partNumber, 'partNumber');
      assertIso(input.now, 'now');
      assertIso(input.leaseExpiresAt, 'leaseExpiresAt');
      if (!input.ownerId || !input.claimOwner) throw new Error('Multipart part claim identity is required');
      const result = await db.prepare(`INSERT INTO "PropertyMediaMultipartPartClaim"
        ("id","sessionId","partNumber","claimOwner","leaseExpiresAt","createdAt")
        SELECT ?,s."id",?,?,?,?
        FROM "PropertyMediaMultipartSession" s
        WHERE s."id"=? AND s."ownerId"=? AND s."status"='UPLOADING'
          AND julianday(s."expiresAt")>julianday(?)
          AND ?<=s."expectedPartCount"
          AND NOT EXISTS (SELECT 1 FROM "PropertyMediaMultipartPart" p
            WHERE p."sessionId"=s."id" AND p."partNumber"=?)
        ON CONFLICT("sessionId","partNumber") DO UPDATE SET
          "claimOwner"=excluded."claimOwner",
          "leaseExpiresAt"=excluded."leaseExpiresAt",
          "createdAt"=excluded."createdAt"
        WHERE julianday("PropertyMediaMultipartPartClaim"."leaseExpiresAt")<=julianday(?)`)
        .bind(crypto.randomUUID(), input.partNumber, input.claimOwner, input.leaseExpiresAt,
          input.now, input.sessionId, input.ownerId, input.now, input.partNumber,
          input.partNumber, input.now).run();
      return result.success && result.meta?.changes === 1;
    },

    async releasePartClaim(input: {
      sessionId: string; partNumber: number; claimOwner: string;
    }): Promise<boolean> {
      const result = await db.prepare(`DELETE FROM "PropertyMediaMultipartPartClaim"
        WHERE "sessionId"=? AND "partNumber"=? AND "claimOwner"=?`)
        .bind(input.sessionId, input.partNumber, input.claimOwner).run();
      return result.success && result.meta?.changes === 1;
    },

    async recordPart(input: {
      sessionId: string; ownerId: string; claimOwner: string; partNumber: number;
      etag: string; byteSize: number; now: string;
    }): Promise<boolean> {
      assertPositiveInteger(input.partNumber, 'partNumber');
      assertPositiveInteger(input.byteSize, 'byteSize');
      assertIso(input.now, 'now');
      // A receipt without its active D1 claim is an expected authorization/race rejection.
      if (!input.ownerId || !input.claimOwner) return false;
      if (!input.etag || input.etag.length > 256 || /[\u0000-\u001f\u007f]/.test(input.etag)) {
        throw new Error('Invalid multipart part receipt');
      }
      const result = await db.prepare(`INSERT INTO "PropertyMediaMultipartPart"
        ("id","sessionId","partNumber","etag","byteSize","createdAt")
        SELECT ?,s."id",?,?,?,?
        FROM "PropertyMediaMultipartSession" s
        INNER JOIN "PropertyMediaMultipartPartClaim" c
          ON c."sessionId"=s."id" AND c."partNumber"=? AND c."claimOwner"=?
        WHERE s."id"=? AND s."ownerId"=? AND s."status"='UPLOADING'
          AND julianday(s."expiresAt")>julianday(?)
          AND julianday(c."leaseExpiresAt")>julianday(?)
          AND ?<=s."expectedPartCount"
          AND ?<=s."partSize"
          AND ((?<s."expectedPartCount" AND ?=s."partSize") OR
            (?=s."expectedPartCount" AND ?=s."expectedBytes"-(s."partSize"*(s."expectedPartCount"-1))))
          AND (SELECT COALESCE(SUM(p."byteSize"),0) FROM "PropertyMediaMultipartPart" p
            WHERE p."sessionId"=s."id") + ? <= s."expectedBytes"
          AND NOT EXISTS (SELECT 1 FROM "PropertyMediaMultipartPart" p
            WHERE p."sessionId"=s."id" AND p."partNumber"=?)
        RETURNING "id"`)
        .bind(crypto.randomUUID(), input.partNumber, input.etag, input.byteSize, input.now,
          input.partNumber, input.claimOwner, input.sessionId, input.ownerId, input.now, input.now,
          input.partNumber, input.byteSize, input.partNumber, input.byteSize, input.partNumber,
          input.byteSize, input.byteSize, input.partNumber)
        .first<{ id: string }>();
      if (!result) return false;
      await this.releasePartClaim({ sessionId: input.sessionId, partNumber: input.partNumber, claimOwner: input.claimOwner });
      return true;
    },

    async listParts(sessionId: string, ownerId: string): Promise<Array<{
      partNumber: number; etag: string; byteSize: number;
    }>> {
      const result = await db.prepare(`SELECT p."partNumber",p."etag",p."byteSize"
        FROM "PropertyMediaMultipartPart" p
        INNER JOIN "PropertyMediaMultipartSession" s ON s."id"=p."sessionId"
        WHERE s."id"=? AND s."ownerId"=? ORDER BY p."partNumber" ASC`)
        .bind(sessionId, ownerId)
        .all<{ partNumber: number; etag: string; byteSize: number }>();
      return result.results ?? [];
    },

    async hasCompletePartSet(sessionId: string, ownerId: string): Promise<boolean> {
      const result = await db.prepare(`SELECT
          s."expectedPartCount",s."expectedBytes",
          COUNT(p."partNumber") AS "partCount",
          COALESCE(SUM(p."byteSize"),0) AS "totalBytes",
          COALESCE(MIN(p."partNumber"),0) AS "firstPart",
          COALESCE(MAX(p."partNumber"),0) AS "lastPart"
        FROM "PropertyMediaMultipartSession" s
        LEFT JOIN "PropertyMediaMultipartPart" p ON p."sessionId"=s."id"
        WHERE s."id"=? AND s."ownerId"=? AND s."status" IN ('UPLOADING','COMPLETING')
        GROUP BY s."id"`)
        .bind(sessionId, ownerId)
        .first<{ expectedPartCount: number; expectedBytes: number; partCount: number; totalBytes: number; firstPart: number; lastPart: number }>();
      return !!result && result.partCount === result.expectedPartCount &&
        result.totalBytes === result.expectedBytes && result.firstPart === 1 &&
        result.lastPart === result.expectedPartCount;
    },

    /** Atomically registers verified media and closes the leased session. Every later statement is gated by the asset insert/existing asset, so a zero-row prerequisite cannot leave partial completion. */
    async commitCompleted(input: {
      session: PropertyMediaMultipartSession; workerId: string; now: string;
      byteSize: number; contentType: string;
    }): Promise<boolean> {
      assertIso(input.now, 'now');
      assertPositiveInteger(input.byteSize, 'byteSize');
      if (input.byteSize !== input.session.expectedBytes || input.contentType !== input.session.contentType ||
          !['IMAGE', 'ORIGINAL_VIDEO'].includes(input.session.mediaKind)) return false;
      const bound = (label: string, sql: string, values: unknown[]) => {
        const placeholders = (sql.match(/\?/g) ?? []).length;
        if (placeholders !== values.length) {
          throw new Error(`Multipart ${label} binding mismatch: ${placeholders} placeholders, ${values.length} values`);
        }
        return db.prepare(sql).bind(...values);
      };
      const activeLease = `EXISTS (SELECT 1 FROM "PropertyMediaMultipartSession" s
        WHERE s."id"=? AND s."status"='COMPLETING' AND s."leaseOwner"=?
          AND julianday(s."leaseExpiresAt")>julianday(?))`;
      let asset: PropertyMediaMultipartD1Statement;
      if (input.session.mediaKind === 'IMAGE') {
        asset = bound('image asset', `INSERT INTO "PropertyImage"
            ("id","objectKey","isPrimary","displayOrder","propertyId","createdAt","section","contentType","byteSize")
            SELECT ?,?,0,0,?,?, 'OTHER',?,?
            WHERE EXISTS (SELECT 1 FROM "PropertyMediaUploadIntent"
              WHERE "id"=? AND "propertyId"=? AND "ownerId"=? AND "objectKey"=?
                AND "mediaKind"='IMAGE' AND "contentType"=? AND "status"='PENDING')
              AND ${activeLease}
              AND NOT EXISTS (SELECT 1 FROM "PropertyImage" WHERE "objectKey"=?)`,
          [crypto.randomUUID(), input.session.objectKey, input.session.propertyId, input.now,
            input.contentType, input.byteSize, input.session.uploadIntentId, input.session.propertyId,
            input.session.ownerId, input.session.objectKey, input.contentType,
            input.session.id, input.workerId, input.now, input.session.objectKey]);
      } else {
        asset = bound('original video asset', `INSERT INTO "PropertyOriginalVideoAsset"
            ("id","propertyId","ownerId","uploadIntentId","objectKey","contentType","byteSize","status","createdAt","updatedAt")
            SELECT ?,?,?,?,?,?,?,'AVAILABLE',?,?
            WHERE EXISTS (SELECT 1 FROM "PropertyMediaUploadIntent"
              WHERE "id"=? AND "propertyId"=? AND "ownerId"=? AND "objectKey"=?
                AND "mediaKind"='ORIGINAL_VIDEO' AND "contentType"=? AND "status"='PENDING')
              AND ${activeLease}
              AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" WHERE "uploadIntentId"=?)`,
          [crypto.randomUUID(), input.session.propertyId, input.session.ownerId, input.session.uploadIntentId,
            input.session.objectKey, input.contentType, input.byteSize, input.now, input.now,
            input.session.uploadIntentId, input.session.propertyId, input.session.ownerId,
            input.session.objectKey, input.contentType, input.session.id, input.workerId, input.now,
            input.session.uploadIntentId]);
      }
      const assetExists = input.session.mediaKind === 'IMAGE'
        ? `EXISTS (SELECT 1 FROM "PropertyImage" WHERE "objectKey"=? AND "propertyId"=?
            AND "contentType"=? AND "byteSize"=?)`
        : `EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" WHERE "uploadIntentId"=?
            AND "propertyId"=? AND "ownerId"=? AND "objectKey"=? AND "contentType"=? AND "byteSize"=?)`;
      const assetArgs = input.session.mediaKind === 'IMAGE'
        ? [input.session.objectKey, input.session.propertyId, input.contentType, input.byteSize]
        : [input.session.uploadIntentId, input.session.propertyId, input.session.ownerId,
            input.session.objectKey, input.contentType, input.byteSize];
      const completedIntent = bound('upload intent', `UPDATE "PropertyMediaUploadIntent"
        SET "status"='COMPLETED',"completedAt"=COALESCE("completedAt",?),"byteSize"=?
        WHERE "id"=? AND "propertyId"=? AND "ownerId"=? AND "objectKey"=?
          AND "mediaKind"=? AND "contentType"=? AND "status" IN ('PENDING','COMPLETED')
          AND ${assetExists}`,
        [input.now, input.byteSize, input.session.uploadIntentId, input.session.propertyId,
          input.session.ownerId, input.session.objectKey, input.session.mediaKind, input.contentType,
          ...assetArgs]);
      const closeSession = bound('multipart session', `UPDATE "PropertyMediaMultipartSession"
        SET "status"='COMPLETED',"completedAt"=?,"updatedAt"=?,"leaseOwner"=NULL,"leaseExpiresAt"=NULL,
            "nextAttemptAt"=NULL,"lastErrorCode"=NULL
        WHERE "id"=? AND "status"='COMPLETING' AND "leaseOwner"=?
          AND julianday("leaseExpiresAt")>julianday(?)
          AND EXISTS (SELECT 1 FROM "PropertyMediaUploadIntent"
            WHERE "id"=? AND "status"='COMPLETED' AND "byteSize"=?)
          AND ${assetExists}`,
        [input.now, input.now, input.session.id, input.workerId, input.now,
          input.session.uploadIntentId, input.byteSize, ...assetArgs]);
      const results = await db.batch([asset, completedIntent, closeSession]);
      if (results.length !== 3 || results.some((result) => !result.success)) return false;
      return (results[2].meta?.changes ?? 0) === 1 &&
        (results[0].meta?.changes ?? 0) <= 1 && (results[1].meta?.changes ?? 0) <= 1;
    },

    async markCompleted(input: { sessionId: string; workerId: string; now: string }): Promise<boolean> {
      assertIso(input.now, 'now');
      const result = await db.prepare(`UPDATE "PropertyMediaMultipartSession"
        SET "status"='COMPLETED',"completedAt"=?,"updatedAt"=?,"leaseOwner"=NULL,"leaseExpiresAt"=NULL,
            "nextAttemptAt"=NULL,"lastErrorCode"=NULL
        WHERE "id"=? AND "status"='COMPLETING' AND "leaseOwner"=? AND julianday("leaseExpiresAt")>julianday(?)`)
        .bind(input.now, input.now, input.sessionId, input.workerId, input.now).run();
      return result.success && result.meta?.changes === 1;
    },

    async markAborted(input: { sessionId: string; workerId: string; now: string }): Promise<boolean> {
      assertIso(input.now, 'now');
      const result = await db.prepare(`UPDATE "PropertyMediaMultipartSession"
        SET "status"='ABORTED',"abortedAt"=?,"updatedAt"=?,"leaseOwner"=NULL,"leaseExpiresAt"=NULL,
            "nextAttemptAt"=NULL,"lastErrorCode"=NULL
        WHERE "id"=? AND "status"='ABORTING' AND "leaseOwner"=? AND julianday("leaseExpiresAt")>julianday(?)`)
        .bind(input.now, input.now, input.sessionId, input.workerId, input.now).run();
      return result.success && result.meta?.changes === 1;
    },

    async scheduleRetry(input: {
      sessionId: string; workerId: string; now: string; nextAttemptAt: string; errorCode: string;
    }): Promise<boolean> {
      assertIso(input.now, 'now');
      assertIso(input.nextAttemptAt, 'nextAttemptAt');
      if (!/^[A-Z0-9_]{1,64}$/.test(input.errorCode)) throw new Error('Invalid multipart recovery error code');
      const result = await db.prepare(`UPDATE "PropertyMediaMultipartSession"
        SET "status"='FAILED',"recoveryAction"=CASE WHEN "status"='COMPLETING' THEN 'COMPLETE' WHEN "status"='ABORTING' THEN 'ABORT' ELSE "recoveryAction" END,
            "nextAttemptAt"=?,"lastErrorCode"=?,"updatedAt"=?,
            "leaseOwner"=NULL,"leaseExpiresAt"=NULL
        WHERE "id"=? AND "leaseOwner"=? AND "status" IN ('COMPLETING','ABORTING','FAILED')
          AND julianday("leaseExpiresAt")>julianday(?)`)
        .bind(input.nextAttemptAt, input.errorCode, input.now, input.sessionId, input.workerId, input.now).run();
      return result.success && result.meta?.changes === 1;
    },
  };
}
