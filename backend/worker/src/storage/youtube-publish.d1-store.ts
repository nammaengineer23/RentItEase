import type { YoutubePublishAsset, YoutubePublishStore } from './youtube-publish-orchestrator';

type D1Meta = { changes?: number };
type D1Result = { success: boolean; meta?: D1Meta; results?: Array<Record<string, unknown>> };
type Statement = {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run<T = unknown>(): Promise<D1Result & { results?: T[] }>;
};
export type YoutubePublishD1Database = {
  prepare(query: string): Statement;
  batch<T = unknown>(statements: Statement[]): Promise<Array<D1Result & { results?: T[] }>>;
};

/**
 * D1 persistence for generated-reel publication. A unique row per asset makes
 * concurrent/duplicate claims fail closed. Publication metadata and attempt
 * completion are committed in one D1 batch. No R2 deletion is exposed.
 */
export function createYoutubePublishD1Store(db: YoutubePublishD1Database): YoutubePublishStore {
  return {
    async findGeneratedReel(input): Promise<YoutubePublishAsset | null> {
      const row = await db.prepare(
        `SELECT r."id", r."ownerId", r."objectKey", r."contentType", r."byteSize",
                r."status", r."youtubePublicationId", c."approved" AS "consentApproved",
                c."revokedAt", c."preparedTitle", c."preparedCaption"
           FROM "PropertyGeneratedReel" r
           INNER JOIN "SocialMarketingConsent" c
             ON c."propertyId" = r."propertyId" AND c."ownerId" = r."ownerId"
          WHERE r."id" = ? AND r."ownerId" = ?`
      ).bind(input.assetId, input.ownerId).first<Record<string, unknown>>();
      if (!row) return null;
      const byteSize = Number(row.byteSize);
      return {
        id: String(row.id),
        ownerId: String(row.ownerId),
        objectKey: String(row.objectKey),
        contentType: String(row.contentType),
        byteSize,
        title: typeof row.preparedTitle === 'string' && row.preparedTitle.trim()
          ? row.preparedTitle : 'RentItEase property reel',
        description: typeof row.preparedCaption === 'string' ? row.preparedCaption : '',
        status: row.status === 'AVAILABLE' ? 'AVAILABLE' : 'DELETED',
        youtubePublicationId: typeof row.youtubePublicationId === 'string' ? row.youtubePublicationId : null,
        marketingConsentActive: row.consentApproved === 1 && row.revokedAt == null,
      };
    },

    async claimAttempt(input) {
      const id = input.attemptId;
      const result = await db.prepare(
        `INSERT INTO "YoutubePublicationAttempt"
          ("id", "assetId", "ownerId", "status", "createdAt", "updatedAt")
         SELECT ?, r."id", r."ownerId", 'CLAIMED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
           FROM "PropertyGeneratedReel" r
          WHERE r."id" = ? AND r."ownerId" = ? AND r."status" = 'AVAILABLE'
            AND r."youtubePublicationId" IS NULL
         ON CONFLICT("assetId") DO NOTHING`
      ).bind(id, input.assetId, input.ownerId).run();
      return result.success && result.meta?.changes === 1;
    },

    async markUploadStarted(input) {
      const result = await db.prepare(
        `UPDATE "YoutubePublicationAttempt"
            SET "status" = 'UPLOADING', "updatedAt" = ?
          WHERE "assetId" = ? AND "id" = ? AND "status" = 'CLAIMED'`
      ).bind(new Date().toISOString(), input.assetId, input.attemptId).run();
      return result.success && result.meta?.changes === 1;
    },

    async recordProviderVideoId(input) {
      const result = await db.prepare(
        `UPDATE "YoutubePublicationAttempt"
            SET "providerVideoId" = ?, "updatedAt" = ?
          WHERE "assetId" = ? AND "id" = ? AND "status" = 'UPLOADING'
            AND ("providerVideoId" IS NULL OR "providerVideoId" = ?)`
      ).bind(input.videoId, new Date().toISOString(), input.assetId, input.attemptId, input.videoId).run();
      return result.success && result.meta?.changes === 1;
    },

    async findReconciliation(input) {
      const row = await db.prepare(
        `SELECT a."providerVideoId", a."status"
           FROM "YoutubePublicationAttempt" a
           INNER JOIN "PropertyGeneratedReel" r ON r."id" = a."assetId"
          WHERE a."assetId" = ? AND a."ownerId" = ? AND a."id" = ?
            AND a."status" IN ('UPLOADING', 'RECONCILIATION_REQUIRED')`
      ).bind(input.assetId, input.ownerId, input.attemptId).first<Record<string, unknown>>();
      if (!row) return null;
      return {
        providerVideoId: typeof row.providerVideoId === 'string' ? row.providerVideoId : null,
        status: row.status === 'UPLOADING' ? 'UPLOADING' as const : 'RECONCILIATION_REQUIRED' as const,
      };
    },

    async markReconciliationRequired(input) {
      await db.prepare(
        `UPDATE "YoutubePublicationAttempt"
            SET "status" = 'RECONCILIATION_REQUIRED', "updatedAt" = ?
          WHERE "assetId" = ? AND "id" = ? AND "status" = 'UPLOADING'`
      ).bind(new Date().toISOString(), input.assetId, input.attemptId).run();
    },

    async releasePreUploadAttempt(input) {
      await db.prepare(
        `DELETE FROM "YoutubePublicationAttempt"
          WHERE "assetId" = ? AND "id" = ? AND "status" = 'CLAIMED'`
      ).bind(input.assetId, input.attemptId).run();
    },

    async recordConfirmedPublication(input) {
      const now = new Date().toISOString();
      // D1 batches are transactional. First transition the exact claimed attempt
      // only when its asset is still publishable; then persist the asset only
      // when that same attempt reached PUBLISHED in this transaction.
      const statements = [
        db.prepare(
          `UPDATE "YoutubePublicationAttempt"
              SET "status" = 'PUBLISHED', "completedAt" = ?, "updatedAt" = ?
            WHERE "assetId" = ? AND "id" = ? AND "status" IN ('UPLOADING', 'RECONCILIATION_REQUIRED')
              AND "providerVideoId" = ?
              AND EXISTS (
                SELECT 1 FROM "PropertyGeneratedReel" r
                 WHERE r."id" = "YoutubePublicationAttempt"."assetId"
                   AND r."status" = 'AVAILABLE' AND r."youtubePublicationId" IS NULL
                   AND EXISTS (
                     SELECT 1 FROM "SocialMarketingConsent" c
                      WHERE c."propertyId" = r."propertyId"
                        AND c."ownerId" = r."ownerId"
                        AND c."approved" = 1 AND c."revokedAt" IS NULL
                   )
              )`
        ).bind(now, now, input.assetId, input.attemptId, input.publicationId),
        db.prepare(
          `UPDATE "PropertyGeneratedReel"
              SET "youtubePublicationId" = ?, "youtubeUrl" = ?, "youtubePublishedAt" = ?, "updatedAt" = ?
            WHERE "id" = ? AND "status" = 'AVAILABLE' AND "youtubePublicationId" IS NULL
              AND EXISTS (
                SELECT 1 FROM "YoutubePublicationAttempt" a
                 WHERE a."assetId" = "PropertyGeneratedReel"."id" AND a."id" = ? AND a."status" = 'PUBLISHED'
              )`
        ).bind(input.publicationId, input.url, input.publishedAt.toISOString(),
          now, input.assetId, input.attemptId),
      ];
      const results = await db.batch(statements);
      return results.length === 2 &&
        results[0].success && results[0].meta?.changes === 1 &&
        results[1].success && results[1].meta?.changes === 1;
    },
  };
}
