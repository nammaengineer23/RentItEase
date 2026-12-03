import { verifyRentItEaseRefreshToken } from './application-refresh-jwt';
import { signApplicationJwtTestToken } from './application-jwt-middleware.synthetic-test';

export async function runApplicationRefreshJwtSyntheticTests() {
  const refreshSecret = 'synthetic-worker-refresh-secret-at-least-32-bytes';
  const accessSecret = 'synthetic-worker-access-secret-at-least-32-bytes';
  const now = 1_900_000_000;
  const claims = {
    sub: 'synthetic-refresh-user',
    email: 'refresh@example.invalid',
    iat: now - 30,
    exp: now + 7 * 24 * 60 * 60,
  };
  const valid = await signApplicationJwtTestToken(claims, refreshSecret);
  const expired = await signApplicationJwtTestToken(
    { ...claims, iat: now - 900, exp: now - 1 },
    refreshSecret,
  );
  const futureNbf = await signApplicationJwtTestToken(
    { ...claims, nbf: now + 1 },
    refreshSecret,
  );
  const accessSigned = await signApplicationJwtTestToken(claims, accessSecret);

  let validAccepted = false;
  try {
    const identity = await verifyRentItEaseRefreshToken(valid, {
      secret: refreshSecret,
      nowSeconds: now,
    });
    validAccepted = identity.userId === claims.sub &&
      identity.email === claims.email &&
      identity.expiresAt === claims.exp;
  } catch {}

  const rejected = async (token: string, secret = refreshSecret) => {
    try {
      await verifyRentItEaseRefreshToken(token, { secret, nowSeconds: now });
      return false;
    } catch {
      return true;
    }
  };

  const tampered = valid.slice(0, -1) + (valid.endsWith('a') ? 'b' : 'a');
  const wrongAlgorithm = await signApplicationJwtTestToken(
    { ...claims, alg: 'none' },
    refreshSecret,
  );
  return {
    validNestJsContractAccepted: validAccepted,
    expiredTokenRejected: await rejected(expired),
    futureNotBeforeRejected: await rejected(futureNbf),
    signatureTamperingRejected: await rejected(tampered),
    accessSecretTokenRejected: await rejected(accessSigned),
    wrongSecretRejected: await rejected(valid, accessSecret),
    malformedTokenRejected: await rejected('not-a-jwt'),
    syntheticOnly: true,
  };
}
