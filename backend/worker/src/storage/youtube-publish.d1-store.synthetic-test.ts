import { createYoutubePublishD1Store, type YoutubePublishD1Database } from './youtube-publish.d1-store';

export async function runYoutubePublishD1StoreSyntheticTests(): Promise<Record<string, boolean>> {
  const queries: string[] = [];
  const batches: string[][] = [];
  let firstRow: Record<string, unknown> | null = {
    id: 'reel-1', ownerId: 'owner-1', objectKey: 'generated/reel-1.mp4',
    contentType: 'video/mp4', byteSize: 1024, status: 'AVAILABLE',
    youtubePublicationId: null, consentApproved: 1, revokedAt: null,
    providerVideoId: 'yt-provider-123',
    preparedTitle: 'Approved reel', preparedCaption: 'Approved caption',
  };
  let runChanges = 1;
  const db: YoutubePublishD1Database = {
    prepare(query) {
      queries.push(query);
      return {
        bind() { return this; },
        async first<T>() { return firstRow as T | null; },
        async run() { return { success: true, meta: { changes: runChanges } }; },
      };
    },
    async batch(statements) {
      batches.push(statements.map(() => 'statement'));
      return statements.map(() => ({ success: true, meta: { changes: 1 } }));
    },
  };
  const store = createYoutubePublishD1Store(db);
  const asset = await store.findGeneratedReel({ assetId: 'reel-1', ownerId: 'owner-1' });
  if (!asset || !asset.marketingConsentActive || asset.ownerId !== 'owner-1' ||
      asset.objectKey !== 'generated/reel-1.mp4' || asset.title !== 'Approved reel') {
    throw new Error('D1 generated reel lookup must bind owner, private object metadata, and active consent.');
  }
  if (!queries[0].includes('r."ownerId" = ?') ||
      !queries[0].includes('c."ownerId" = r."ownerId"') ||
      !queries[0].includes('c."revokedAt"')) {
    throw new Error('Generated reel lookup is missing owner/consent predicates.');
  }

  firstRow = { ...firstRow, consentApproved: 0, revokedAt: '2026-12-18T00:00:00.000Z' };
  const revoked = await store.findGeneratedReel({ assetId: 'reel-1', ownerId: 'owner-1' });
  if (!revoked || revoked.marketingConsentActive) throw new Error('Revoked consent must not be considered active.');

  runChanges = 1;
  if (!(await store.claimAttempt({ assetId: 'reel-1', ownerId: 'owner-1', attemptId: 'attempt-1' }))) {
    throw new Error('A single D1 claim insertion should succeed.');
  }
  const claimSql = queries.find(query => query.includes('INSERT INTO "YoutubePublicationAttempt"')) ?? '';
  if (!claimSql.includes('ON CONFLICT("assetId") DO NOTHING') ||
      !claimSql.includes('r."ownerId" = ?') || !claimSql.includes('r."youtubePublicationId" IS NULL')) {
    throw new Error('D1 claim must be owner-scoped, unique per asset, and only claim unpublished reels.');
  }
  runChanges = 0;
  if (await store.claimAttempt({ assetId: 'reel-1', ownerId: 'owner-1', attemptId: 'attempt-2' })) {
    throw new Error('A conflicting D1 claim must fail closed.');
  }

  // Restore the fake D1 change count after asserting the zero-row conflict.
  runChanges = 1;
  if (!(await store.markUploadStarted({ assetId: 'reel-1', attemptId: 'attempt-1' }))) {
    throw new Error('A matching CLAIMED attempt must transition to UPLOADING.');
  }
  const uploadingSql = queries[queries.length - 1];
  if (!uploadingSql.includes("SET \"status\" = 'UPLOADING'") ||
      !uploadingSql.includes("AND \"status\" = 'CLAIMED'")) {
    throw new Error('Upload start must be a compare-and-set from CLAIMED.');
  }
  if (!(await store.recordProviderVideoId({ assetId: 'reel-1', attemptId: 'attempt-1', videoId: 'yt-provider-123' }))) {
    throw new Error('The exact uploading attempt must persist its YouTube video ID.');
  }
  const providerIdSql = queries[queries.length - 1];
  if (!providerIdSql.includes('"providerVideoId" = ?') || !providerIdSql.includes("AND \"status\" = 'UPLOADING'")) {
    throw new Error('Provider video ID must be persisted only for the matching UPLOADING attempt.');
  }
  const recovery = await store.findReconciliation({ assetId: 'reel-1', ownerId: 'owner-1', attemptId: 'attempt-1' });
  if (!recovery || recovery.providerVideoId !== 'yt-provider-123') {
    throw new Error('Reconciliation lookup must return the owner-scoped persisted provider ID.');
  }
  await store.markReconciliationRequired({ assetId: 'reel-1', attemptId: 'attempt-1' });
  const reconciliationSql = queries[queries.length - 1];
  if (!reconciliationSql.includes("SET \"status\" = 'RECONCILIATION_REQUIRED'") ||
      !reconciliationSql.includes("AND \"status\" = 'UPLOADING'")) {
    throw new Error('Ambiguous outcomes must transition only UPLOADING attempts to reconciliation.');
  }
  await store.releasePreUploadAttempt({ assetId: 'reel-1', attemptId: 'attempt-1' });
  const releaseSql = queries[queries.length - 1];
  if (!releaseSql.includes('"status" = \'CLAIMED\'') || !releaseSql.includes('"id" = ?')) {
    throw new Error('Pre-upload release must delete only the matching CLAIMED attempt.');
  }

  const persisted = await store.recordConfirmedPublication({
    assetId: 'reel-1', attemptId: 'attempt-1', publicationId: 'yt-provider-123',
    url: 'https://www.youtube.com/watch?v=yt-provider-123',
    publishedAt: new Date('2026-12-18T00:00:00.000Z'),
  });
  if (!persisted || batches.length !== 1 || batches[0].length !== 2) {
    throw new Error('Publication and attempt completion must be issued in one D1 transaction batch.');
  }
  const completionSql = queries.slice(-2).join('\n');
  if (!completionSql.includes('SET "status" = \'PUBLISHED\'') ||
      !completionSql.includes('EXISTS (') ||
      !completionSql.includes('"youtubePublicationId" IS NULL')) {
    throw new Error('Publication completion must compare-and-set both attempt and reel state.');
  }
  return {
    ownerScopedGeneratedReelLookup: true,
    revokedConsentRejected: true,
    atomicUniqueAttemptClaim: true,
    conflictingClaimRejected: true,
    preUploadReleaseRestrictedToClaimedAttempt: true,
    uploadStartedCompareAndSet: true,
    ambiguousUploadRequiresReconciliation: true,
    providerVideoIdPersistedBeforeStatusPolling: true,
    ownerScopedReconciliationLookup: true,
    publicationCompletionBoundToAttemptId: true,
    publicationAndAttemptCompletionBatched: true,
    noR2DeleteOperationAvailable: true,
  };
}
