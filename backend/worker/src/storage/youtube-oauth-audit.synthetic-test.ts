import { createYoutubeOAuthAuditD1Repository, type YoutubeOAuthAuditD1Database } from './youtube-oauth-audit.d1';

export async function runYoutubeOAuthAuditSyntheticTests(): Promise<Record<string, boolean>> {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const db: YoutubeOAuthAuditD1Database = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async run() { calls.push({ sql, values }); return { success: true, meta: { changes: 1 } }; },
        async all<T>() {
          calls.push({ sql, values });
          return { success: true, results: [{
            id: 'audit-1', ownerId: 'owner-1', credentialId: 'credential-1',
            eventType: 'REFRESHED', outcome: 'SUCCESS', createdAt: '2026-12-11T00:00:00.000Z',
          } as T] };
        },
      };
    },
  };
  const repo = createYoutubeOAuthAuditD1Repository(db);
  const checks: Record<string, boolean> = {};
  checks.recordsAllowlistedLifecycleEvent = await repo.record({
    id: 'audit-1', ownerId: 'owner-1', credentialId: 'credential-1',
    eventType: 'REFRESHED', outcome: 'SUCCESS', createdAt: '2026-12-11T00:00:00.000Z',
  });
  checks.rejectsInvalidIdentifiersAndTimestamps = !(await repo.record({
    id: 'bad\nowner', ownerId: 'owner-1', eventType: 'REFRESHED',
    outcome: 'SUCCESS', createdAt: 'not-a-date',
  }));
  const events = await repo.listForOwner({ ownerId: 'owner-1', limit: 500 });
  checks.listsOnlySafeAuditFields = events.length === 1 &&
    !('accessToken' in events[0]) && !('refreshToken' in events[0]) &&
    !('ciphertext' in events[0]) && !('iv' in events[0]) && !('key' in events[0]);
  checks.boundsOwnerHistoryLimit = calls.some((call) => call.sql.includes('ORDER BY "createdAt" DESC LIMIT ?') && call.values[1] === 100);
  checks.doesNotAcceptArbitraryMetadata = !calls[0].sql.includes('metadata') && !calls[0].sql.includes('token');
  if (Object.values(checks).some((value) => value !== true)) {
    throw new Error(`YouTube OAuth audit synthetic checks failed: ${Object.entries(checks).filter(([, value]) => !value).map(([key]) => key).join(', ')}`);
  }
  return checks;
}
