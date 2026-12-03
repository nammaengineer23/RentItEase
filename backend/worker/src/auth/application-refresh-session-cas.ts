import type { MatchedCanonicalRefreshSession } from './application-refresh-session';

export interface RefreshSessionCasStatement {
  bind(...values: unknown[]): RefreshSessionCasStatement;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}

export interface RefreshSessionCasDatabase {
  prepare(sql: string): RefreshSessionCasStatement;
}

export type RefreshSessionCasTableSet = 'application' | 'probe';

const TABLES: Record<RefreshSessionCasTableSet, { refresh: string; user: string }> = {
  application: { refresh: '"RefreshToken"', user: '"User"' },
  probe: { refresh: '"AuthPortRefreshTokenProbe"', user: '"AuthPortUserProbe"' },
};

/**
 * Atomically replace the exact previously matched refresh hash.
 *
 * The UPDATE itself re-checks session identity, owner, previous hash,
 * strict expiry, and canonical account eligibility. Exactly one changed row
 * is the only success signal. This function does not mint or return tokens.
 */
export async function consumeCanonicalRefreshSessionCas(
  db: RefreshSessionCasDatabase,
  matched: MatchedCanonicalRefreshSession,
  replacementHash: string,
  replacementExpiresAt: Date,
  now: Date = new Date(),
  tableSet: RefreshSessionCasTableSet = 'application',
): Promise<boolean> {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('Refresh-session CAS clock is invalid');
  }
  if (
    !(replacementExpiresAt instanceof Date) ||
    !Number.isFinite(replacementExpiresAt.getTime()) ||
    replacementExpiresAt.getTime() <= now.getTime()
  ) {
    throw new Error('Replacement refresh-session expiry must be in the future');
  }
  if (
    typeof replacementHash !== 'string' ||
    !/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(replacementHash)
  ) {
    throw new Error('Replacement refresh-session hash is malformed');
  }
  if (
    !matched?.user?.id ||
    !matched.session?.id ||
    !matched.session.hashedToken ||
    !(matched.session.expiresAt instanceof Date) ||
    !Number.isFinite(matched.session.expiresAt.getTime())
  ) {
    return false;
  }

  const tables = TABLES[tableSet];
  const sql = `UPDATE ${tables.refresh}
    SET "hashedToken" = ?, "expiresAt" = ?
    WHERE "id" = ? AND "userId" = ? AND "hashedToken" = ? AND "expiresAt" > ?
      AND EXISTS (
        SELECT 1 FROM ${tables.user}
        WHERE "id" = ? AND "isActive" = 1 AND "deletedAt" IS NULL
      )`;

  const result = await db.prepare(sql).bind(
    replacementHash,
    replacementExpiresAt.toISOString(),
    matched.session.id,
    matched.user.id,
    matched.session.hashedToken,
    now.toISOString(),
    matched.user.id,
  ).run();

  if (!result.success) throw new Error('Refresh-session CAS write was not successful');
  if (result.meta.changes === 1) return true;
  if (result.meta.changes === 0) return false;
  throw new Error('Refresh-session CAS affected an unexpected number of rows');
}
