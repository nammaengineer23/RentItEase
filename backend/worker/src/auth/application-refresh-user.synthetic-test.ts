import type { ApplicationUserLookup } from './canonical-application-user';
import { resolveCanonicalRefreshUser } from './application-refresh-user';

interface FixtureUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  deletedAt: Date | null;
}

function fixtureStore(user: FixtureUser | null, shouldThrow = false): ApplicationUserLookup {
  return {
    user: {
      findUnique: async () => {
        if (shouldThrow) throw new Error('synthetic D1 lookup failure');
        return user;
      },
    },
  } as ApplicationUserLookup;
}

export async function runApplicationRefreshUserSyntheticTests() {
  const active: FixtureUser = {
    id: 'refresh-user-active',
    fullName: 'Refresh Fixture User',
    email: 'canonical@example.invalid',
    role: 'OWNER',
    isActive: true,
    deletedAt: null,
  };
  const staleEmailIdentity = {
    userId: active.id,
    email: 'attacker-controlled-stale@example.invalid',
  };

  const canonical = await resolveCanonicalRefreshUser(fixtureStore(active), staleEmailIdentity);
  const missing = await resolveCanonicalRefreshUser(fixtureStore(null), staleEmailIdentity);
  const inactive = await resolveCanonicalRefreshUser(
    fixtureStore({ ...active, isActive: false }),
    staleEmailIdentity,
  );
  const deleted = await resolveCanonicalRefreshUser(
    fixtureStore({ ...active, deletedAt: new Date('2026-12-01T00:00:00.000Z') }),
    staleEmailIdentity,
  );
  const invalidRole = await resolveCanonicalRefreshUser(
    fixtureStore({ ...active, role: 'SUPERUSER' }),
    staleEmailIdentity,
  );
  const invalidSubject = await resolveCanonicalRefreshUser(
    fixtureStore(active),
    { userId: 'x'.repeat(129) },
  );

  let databaseFailurePropagated = false;
  try {
    await resolveCanonicalRefreshUser(fixtureStore(active, true), staleEmailIdentity);
  } catch {
    databaseFailurePropagated = true;
  }

  return {
    canonicalUserResolved: canonical?.id === active.id,
    canonicalEmailReturned: canonical?.email === active.email,
    tokenEmailIgnored: canonical?.email !== staleEmailIdentity.email,
    canonicalRoleReturned: canonical?.role === 'OWNER',
    missingUserRejected: missing === null,
    inactiveUserRejected: inactive === null,
    softDeletedUserRejected: deleted === null,
    invalidRoleRejected: invalidRole === null,
    invalidSubjectRejected: invalidSubject === null,
    databaseFailurePropagated,
    syntheticOnly: true,
  };
}
