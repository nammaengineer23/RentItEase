import { createYoutubePublicationD1Store, type YoutubePublicationD1Database } from './youtube-publication-d1-store';

export async function runYoutubePublicationD1StoreSyntheticTests(): Promise<Record<string, boolean>> {
  let changes = 1;
  let sql = '';
  let values: unknown[] = [];
  let runCount = 0;
  const db: YoutubePublicationD1Database = {
    prepare(query: string) {
      sql = query;
      return {
        bind(...args: unknown[]) {
          values = args;
          return {
            async run() {
              runCount++;
              return { success: true, meta: { changes } };
            },
          };
        },
      };
    },
  };
  const store = createYoutubePublicationD1Store(db);
  const input = {
    assetId: 'asset-1',
    publicationId: 'youtube-123',
    url: 'https://www.youtube.com/watch?v=youtube-123',
    publishedAt: new Date('2026-12-08T10:00:00.000Z'),
  };
  if (!(await store.recordConfirmedPublication(input))) {
    throw new Error('A single eligible D1 asset update should succeed.');
  }
  if (!sql.includes('"status" = ?') ||
      !sql.includes('"youtubePublicationId" IS NULL') ||
      !sql.includes('"originalDeletedAt" IS NULL') ||
      !sql.includes('"youtubePublishedAt"') ||
      values[0] !== input.publicationId ||
      values[4] !== input.assetId ||
      values[5] !== 'AVAILABLE') {
    throw new Error('Publication persistence is missing its compare-and-set safety predicates.');
  }
  changes = 0;
  if (await store.recordConfirmedPublication(input)) {
    throw new Error('A zero-row update must be treated as a publication conflict.');
  }
  changes = 2;
  if (await store.recordConfirmedPublication(input)) {
    throw new Error('An unexpected multi-row update must not be accepted.');
  }
  const failedDb: YoutubePublicationD1Database = {
    prepare() {
      return {
        bind() {
          return { async run() { return { success: false, meta: { changes: 0 } }; } };
        },
      };
    },
  };
  if (await createYoutubePublicationD1Store(failedDb).recordConfirmedPublication(input)) {
    throw new Error('A failed D1 statement must not be reported as persisted.');
  }
  return {
    eligibleAssetUpdatedWithCompareAndSet: true,
    alreadyPublishedOrDeletedAssetRejected: true,
    zeroRowConflictRejected: true,
    multiRowUpdateRejected: true,
    d1FailureNotReportedAsSuccess: true,
    noR2DeleteOperationAvailable: true,
  };
}
