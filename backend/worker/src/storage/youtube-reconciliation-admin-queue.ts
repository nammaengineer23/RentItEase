type D1Result = { success: boolean; meta?: { changes?: number }; results?: Array<Record<string, unknown>> };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<D1Result>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
};
type QueueDatabase = { prepare(query: string): D1Statement };
type QueueContext = {
  env: { DB: QueueDatabase };
  header(name: string, value: string): void;
  get(key: string): unknown;
  req: { query(name: string): string | undefined };
  json(value: unknown, status?: number): Response;
};

/** Read-only admin queue. Audit must persist before any queue data is read. */
export function createAdminYoutubeReconciliationQueueHandler() {
  return async (context: QueueContext): Promise<Response> => {
    context.header('Cache-Control', 'no-store');
    context.header('Pragma', 'no-cache');
    try {
      const admin = context.get('applicationUser') as { id?: unknown } | undefined;
      if (!admin || typeof admin.id !== 'string' || !admin.id) {
        return context.json({ status: 'unavailable', error: 'The reconciliation queue is unavailable.' }, 503);
      }
      const audit = await context.env.DB.prepare(
        `INSERT INTO "AdminAuditLog"
          ("id", "adminId", "action", "resource", "resourceId", "createdAt")
         VALUES (?, ?, 'VIEW_YOUTUBE_RECONCILIATION_QUEUE', 'YOUTUBE_PUBLICATION_ATTEMPT', NULL, ?)`
      ).bind(crypto.randomUUID(), admin.id, new Date().toISOString()).run();
      if (!audit.success || audit.meta?.changes !== 1) {
        return context.json({ status: 'unavailable', error: 'The reconciliation audit record could not be saved.' }, 503);
      }
      const requestedLimit = Number(context.req.query('limit') ?? '25');
      const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 50) : 25;
      const result = await context.env.DB.prepare(
        `SELECT a."id" AS "attemptId", a."assetId", a."ownerId", a."status",
                a."providerVideoId", a."createdAt", a."updatedAt",
                r."status" AS "assetStatus", r."youtubePublicationId",
                c."approved" AS "consentApproved", c."revokedAt"
           FROM "YoutubePublicationAttempt" a
           INNER JOIN "PropertyGeneratedReel" r ON r."id" = a."assetId"
           LEFT JOIN "SocialMarketingConsent" c
             ON c."propertyId" = r."propertyId" AND c."ownerId" = r."ownerId"
          WHERE a."status" IN ('UPLOADING', 'RECONCILIATION_REQUIRED')
          ORDER BY a."updatedAt" ASC
          LIMIT ?`
      ).bind(limit).all<Record<string, unknown>>();
      const attempts = (result.results ?? []).map((row) => ({
        attemptId: String(row.attemptId),
        assetId: String(row.assetId),
        ownerId: String(row.ownerId),
        status: String(row.status),
        providerVideoId: typeof row.providerVideoId === 'string' ? row.providerVideoId : null,
        createdAt: String(row.createdAt),
        updatedAt: String(row.updatedAt),
        assetStatus: String(row.assetStatus),
        alreadyPublished: row.youtubePublicationId != null,
        marketingConsentActive: row.consentApproved === 1 && row.revokedAt == null,
        manualReviewRequired: row.providerVideoId == null ||
          row.youtubePublicationId != null || row.assetStatus !== 'AVAILABLE' ||
          !(row.consentApproved === 1 && row.revokedAt == null),
      }));
      return context.json({ status: 'ok', count: attempts.length, attempts });
    } catch {
      return context.json({ status: 'unavailable', error: 'The YouTube reconciliation queue is unavailable.' }, 503);
    }
  };
}
