import type { CanonicalApplicationUser, ApplicationUserLookup } from './canonical-application-user';
import { resolveCanonicalApplicationUser } from './canonical-application-user';
import type { RentItEaseRefreshIdentity } from './application-refresh-jwt';

/**
 * Resolve refresh-token subject against the current canonical D1 user.
 * The token email is intentionally ignored; callers must mint replacement
 * tokens with the email returned from this lookup.
 */
export async function resolveCanonicalRefreshUser(
  store: ApplicationUserLookup,
  identity: Pick<RentItEaseRefreshIdentity, 'userId'>,
): Promise<CanonicalApplicationUser | null> {
  return resolveCanonicalApplicationUser(store, identity.userId);
}
