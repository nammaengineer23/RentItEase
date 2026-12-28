export interface CanonicalFirebaseUser {
  id: string;
  fullName: string;
  email: string;
  role: 'USER' | 'OWNER' | 'ADMIN';
}

export interface FirebaseUserLookup {
  user: {
    findUnique(args: {
      where: { firebaseUid: string };
      select: {
        id: true;
        fullName: true;
        email: true;
        role: true;
        isActive: true;
        deletedAt: true;
      };
    }): Promise<{
      id: string;
      fullName: string;
      email: string;
      role: string;
      isActive: boolean;
      deletedAt: Date | null;
    } | null>;
  };
}

/**
 * Resolves a verified Firebase subject to the canonical application account.
 *
 * Firebase UID is the only lookup key. Email claims are deliberately ignored:
 * they may be absent, changed, unverified, or collide with an existing account.
 * This function never auto-creates or links accounts.
 */
export async function resolveCanonicalFirebaseUser(
  store: FirebaseUserLookup,
  firebaseUid: string,
): Promise<CanonicalFirebaseUser | null> {
  if (
    typeof firebaseUid !== 'string' ||
    firebaseUid.length < 1 ||
    firebaseUid.length > 128
  ) {
    return null;
  }

  const user = await store.user.findUnique({
    where: { firebaseUid },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      isActive: true,
      deletedAt: true,
    },
  });

  if (!user || !user.isActive || user.deletedAt !== null) {
    return null;
  }
  if (user.role !== 'USER' && user.role !== 'OWNER' && user.role !== 'ADMIN') {
    return null;
  }

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
  };
}
