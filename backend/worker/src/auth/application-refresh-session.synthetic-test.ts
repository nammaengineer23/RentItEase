import type { ApplicationUserLookup } from './canonical-application-user';
import type { RefreshSessionLookup, StoredRefreshSessionCandidate } from './application-refresh-session';
import { findCanonicalRefreshSession } from './application-refresh-session';
import { hashRefreshTokenForStorage } from './bcrypt-refresh-hash';

interface FixtureUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  deletedAt: Date | null;
}

function fixtureStore(user: FixtureUser | null, sessions: StoredRefreshSessionCandidate[], options?: {
  userFailure?: boolean;
  sessionFailure?: boolean;
}): RefreshSessionLookup {
  const base: ApplicationUserLookup = {
    user: {
      findUnique: async () => {
        if (options?.userFailure) throw new Error('synthetic canonical user lookup failure');
        return user;
      },
    },
  } as ApplicationUserLookup;
  return {
    ...base,
    refreshToken: {
      findMany: async ({ where }) => {
        if (options?.sessionFailure) throw new Error('synthetic refresh session lookup failure');
        return sessions.filter(() => where.userId === user?.id);
      },
    },
  } as RefreshSessionLookup;
}

export async function runApplicationRefreshSessionSyntheticTests() {
  const now = new Date('2026-12-03T12:00:00.000Z');
  const active: FixtureUser = {
    id: 'refresh-session-active',
    fullName: 'Refresh Session Fixture',
    email: 'canonical-session@example.invalid',
    role: 'OWNER',
    isActive: true,
    deletedAt: null,
  };
  const presented = 'synthetic-refresh-token-value-for-session-match-v1';
  const matchingHash = await hashRefreshTokenForStorage(presented);
  const wrongHash = await hashRefreshTokenForStorage('different-synthetic-refresh-token-value-v1');
  const validSession: StoredRefreshSessionCandidate = {
    id: 'session-valid',
    expiresAt: new Date(now.getTime() + 60_000),
    hashedToken: matchingHash,
  };
  const expiredSession: StoredRefreshSessionCandidate = {
    id: 'session-expired',
    expiresAt: new Date(now.getTime()),
    hashedToken: matchingHash,
  };
  const wrongSession: StoredRefreshSessionCandidate = {
    id: 'session-wrong-token',
    expiresAt: new Date(now.getTime() + 60_000),
    hashedToken: wrongHash,
  };
  const malformedHashSession: StoredRefreshSessionCandidate = {
    id: 'session-malformed-hash',
    expiresAt: new Date(now.getTime() + 60_000),
    hashedToken: 'not-a-bcrypt-hash',
  };

  const matched = await findCanonicalRefreshSession(
    fixtureStore(active, [expiredSession, wrongSession, malformedHashSession, validSession]),
    { userId: active.id },
    presented,
    now,
  );
  const wrongToken = await findCanonicalRefreshSession(
    fixtureStore(active, [wrongSession]),
    { userId: active.id },
    presented,
    now,
  );
  const expiredOnly = await findCanonicalRefreshSession(
    fixtureStore(active, [expiredSession]),
    { userId: active.id },
    presented,
    now,
  );
  const inactive = await findCanonicalRefreshSession(
    fixtureStore({ ...active, isActive: false }, [validSession]),
    { userId: active.id },
    presented,
    now,
  );
  const deleted = await findCanonicalRefreshSession(
    fixtureStore({ ...active, deletedAt: new Date('2026-12-01T00:00:00.000Z') }, [validSession]),
    { userId: active.id },
    presented,
    now,
  );
  const duplicateMatch = await findCanonicalRefreshSession(
    fixtureStore(active, [validSession, { ...validSession, id: 'session-duplicate' }]),
    { userId: active.id },
    presented,
    now,
  );
  const malformedToken = await findCanonicalRefreshSession(
    fixtureStore(active, [validSession]),
    { userId: active.id },
    '',
    now,
  );

  let userDatabaseFailurePropagated = false;
  try {
    await findCanonicalRefreshSession(
      fixtureStore(active, [validSession], { userFailure: true }),
      { userId: active.id },
      presented,
      now,
    );
  } catch {
    userDatabaseFailurePropagated = true;
  }

  let sessionDatabaseFailurePropagated = false;
  try {
    await findCanonicalRefreshSession(
      fixtureStore(active, [], { sessionFailure: true }),
      { userId: active.id },
      presented,
      now,
    );
  } catch {
    sessionDatabaseFailurePropagated = true;
  }

  return {
    matchingBcryptSessionFound: matched?.session.id === validSession.id,
    canonicalDatabaseEmailReturned: matched?.user.email === active.email,
    wrongTokenRejected: wrongToken === null,
    exactExpiryBoundaryRejected: expiredOnly === null,
    inactiveUserRejected: inactive === null,
    softDeletedUserRejected: deleted === null,
    duplicateMatchingSessionsRejected: duplicateMatch === null,
    malformedPresentedTokenRejected: malformedToken === null,
    malformedStoredHashIgnored: matched?.session.id === validSession.id,
    userDatabaseFailurePropagated,
    sessionDatabaseFailurePropagated,
    readOnlyLookup: true,
    syntheticOnly: true,
  };
}
