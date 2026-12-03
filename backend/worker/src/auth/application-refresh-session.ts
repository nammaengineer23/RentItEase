import type { CanonicalApplicationUser } from './canonical-application-user';
import { resolveCanonicalRefreshUser } from './application-refresh-user';
import type { ApplicationUserLookup } from './canonical-application-user';
import type { RentItEaseRefreshIdentity } from './application-refresh-jwt';
import { compareStoredRefreshToken } from './bcrypt-refresh-hash';

export interface StoredRefreshSessionCandidate {
  id: string;
  expiresAt: Date;
  hashedToken: string;
}

export interface RefreshSessionLookup extends ApplicationUserLookup {
  refreshToken: {
    findMany(args: {
      where: { userId: string };
      select: { id: true; expiresAt: true; hashedToken: true };
    }): Promise<StoredRefreshSessionCandidate[]>;
  };
}

export interface MatchedCanonicalRefreshSession {
  user: CanonicalApplicationUser;
  session: StoredRefreshSessionCandidate;
}

/**
 * Resolve an already signature-verified refresh identity to its active
 * canonical user and exactly matching, unexpired bcrypt-backed session.
 *
 * This is a read/validation step only: it does not consume or rotate a row.
 * Database errors intentionally propagate so callers can fail closed.
 */
export async function findCanonicalRefreshSession(
  store: RefreshSessionLookup,
  identity: Pick<RentItEaseRefreshIdentity, 'userId'>,
  presentedToken: string,
  now: Date = new Date(),
): Promise<MatchedCanonicalRefreshSession | null> {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('Refresh-session lookup clock is invalid');
  }
  if (typeof presentedToken !== 'string' || presentedToken.length < 1 || presentedToken.length > 8192) {
    return null;
  }

  const user = await resolveCanonicalRefreshUser(store, identity);
  if (!user) return null;

  const candidates = await store.refreshToken.findMany({
    where: { userId: user.id },
    select: { id: true, expiresAt: true, hashedToken: true },
  });

  let matched: StoredRefreshSessionCandidate | null = null;
  for (const candidate of candidates) {
    if (
      !(candidate.expiresAt instanceof Date) ||
      !Number.isFinite(candidate.expiresAt.getTime()) ||
      candidate.expiresAt.getTime() <= now.getTime()
    ) {
      continue;
    }
    if (await compareStoredRefreshToken(presentedToken, candidate.hashedToken)) {
      // Do not stop early: compare every candidate so list position does not
      // reveal which session matched. A duplicate match is treated as invalid.
      if (matched !== null) return null;
      matched = candidate;
    }
  }

  return matched ? { user, session: matched } : null;
}
