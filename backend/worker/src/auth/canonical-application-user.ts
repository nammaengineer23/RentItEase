export interface CanonicalApplicationUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  photoUrl?: string | null;
  role: 'USER' | 'OWNER' | 'ADMIN';
}

export interface ApplicationUserLookup {
  user: {
    findUnique(args: {
      where: { id: string };
      select: {
        id: true;
        fullName: true;
        email: true;
        phone: true;
        photoUrl: true;
        role: true;
        isActive: true;
        deletedAt: true;
      };
    }): Promise<{
      id: string;
      fullName: string;
      email: string;
      phone: string | null;
      photoUrl: string | null;
      role: string;
      isActive: boolean;
      deletedAt: Date | null;
    } | null>;
  };
}

/** Resolve the RentItEase JWT subject against the canonical application user ID. */
export async function resolveCanonicalApplicationUser(
  store: ApplicationUserLookup,
  userId: string,
): Promise<CanonicalApplicationUser | null> {
  if (typeof userId !== 'string' || userId.length < 1 || userId.length > 128) {
    return null;
  }

  const user = await store.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      photoUrl: true,
      role: true,
      isActive: true,
      deletedAt: true,
    },
  });

  if (!user || !user.isActive || user.deletedAt !== null) return null;
  if (user.role !== 'USER' && user.role !== 'OWNER' && user.role !== 'ADMIN') {
    return null;
  }

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    photoUrl: user.photoUrl,
    role: user.role,
  };
}
