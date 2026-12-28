import type { YoutubePublicationStore } from './youtube-publication-confirmation';

type D1Result = { success: boolean; meta?: { changes?: number } };
type D1PreparedStatement = {
  bind(...values: unknown[]): D1PreparedStatement;
  run<T = unknown>(): Promise<D1Result & { results?: T[] }>;
};
export type YoutubePublicationD1Database = {
  prepare(query: string): D1PreparedStatement;
};

/**
 * Compare-and-set persistence. It cannot delete or mutate the R2 object.
 * Only an AVAILABLE asset with no prior publication and no deletion timestamp
 * can receive the confirmed YouTube publication metadata.
 */
export function createYoutubePublicationD1Store(db: YoutubePublicationD1Database): YoutubePublicationStore {
  return {
    async recordConfirmedPublication(input) {
      const result = await db.prepare(
        'UPDATE "PropertyOriginalVideoAsset" SET "youtubePublicationId" = ?, "youtubeUrl" = ?, "youtubePublishedAt" = ?, "updatedAt" = ? WHERE "id" = ? AND "status" = ? AND "youtubePublicationId" IS NULL AND "originalDeletedAt" IS NULL'
      ).bind(
        input.publicationId,
        input.url,
        input.publishedAt.toISOString(),
        new Date().toISOString(),
        input.assetId,
        'AVAILABLE',
      ).run();
      return result.success && result.meta?.changes === 1;
    },
  };
}
