import { consumeThenReleaseRefreshTokenPair } from './application-refresh-rotation';

export async function runApplicationRefreshRotationSyntheticTests() {
  let preparedCount = 0;
  let consumedCount = 0;
  const expectedHash = '$2b$10

  let casReceivedPreparedReplacement = false;
  const success = await consumeThenReleaseRefreshTokenPair(prepare, async (prepared) => {
    consumedCount += 1;
    casReceivedPreparedReplacement = prepared.replacementHash === expectedHash &&
      prepared.replacementExpiresAt === expectedExpiry;
    return true;
  });
  const successReleasedOnlyPair = success?.accessToken === 'synthetic-access-token-never-delivered-before-cas' &&
    success.refreshToken === 'synthetic-refresh-token-never-delivered-before-cas';

  let lostRaceReleasedPair = false;
  const lostRace = await consumeThenReleaseRefreshTokenPair(prepare, async () => {
    consumedCount += 1;
    return false;
  });
  lostRaceReleasedPair = lostRace !== null;

  let ambiguousErrorPropagated = false;
  let ambiguousErrorReleasedPair = false;
  try {
    await consumeThenReleaseRefreshTokenPair(prepare, async () => {
      consumedCount += 1;
      // Simulates D1 committing the CAS but the response being lost.
      throw new Error('synthetic ambiguous D1 transport outcome after commit');
    });
    ambiguousErrorReleasedPair = true;
  } catch (error) {
    ambiguousErrorPropagated = error instanceof Error &&
      error.message.includes('ambiguous D1 transport outcome');
  }

  let preparationFailurePropagated = false;
  let consumeAfterPreparationFailure = false;
  try {
    await consumeThenReleaseRefreshTokenPair(async () => {
      throw new Error('synthetic token preparation failure');
    }, async () => {
      consumeAfterPreparationFailure = true;
      return true;
    });
  } catch (error) {
    preparationFailurePropagated = error instanceof Error &&
      error.message.includes('token preparation failure');
  }

  let invalidPairRejected = false;
  try {
    await consumeThenReleaseRefreshTokenPair(async () => ({
      accessToken: '',
      refreshToken: 'synthetic-refresh-token',
      replacementHash: expectedHash,
      replacementExpiresAt: expectedExpiry,
    }), async () => true);
  } catch {
    invalidPairRejected = true;
  }

  const checks = {
    confirmedCasReleasesPair: successReleasedOnlyPair,
    casUsesExactPreparedReplacement: casReceivedPreparedReplacement,
    lostCasRaceReleasesNoPair: !lostRaceReleasedPair,
    ambiguousWriteErrorPropagates: ambiguousErrorPropagated,
    ambiguousWriteErrorReleasesNoPair: !ambiguousErrorReleasedPair,
    preparationFailurePropagates: preparationFailurePropagated,
    preparationFailureDoesNotConsume: !consumeAfterPreparationFailure,
    malformedPairRejected: invalidPairRejected,
    preparationInvokedForThreeConsumeCasesAndMalformedPair: preparedCount === 4,
    consumeInvokedExactlyForThreePreparedPairs: consumedCount === 3,
  };

  if (!Object.values(checks).every(Boolean)) {
    throw new Error('Application refresh token release safety checks failed');
  }
  return checks;
}
 + 'a'.repeat(53);
  const expectedExpiry = new Date('2100-01-01T00:00:00.000Z');
  const prepare = async () => {
    preparedCount += 1;
    return {
      accessToken: 'synthetic-access-token-never-delivered-before-cas',
      refreshToken: 'synthetic-refresh-token-never-delivered-before-cas',
      replacementHash: expectedHash,
      replacementExpiresAt: expectedExpiry,
    };
  };

  const success = await consumeThenReleaseRefreshTokenPair(prepare, async () => {
    consumedCount += 1;
    return true;
  });
  const successReleasedOnlyPair = success?.accessToken === 'synthetic-access-token-never-delivered-before-cas' &&
    success.refreshToken === 'synthetic-refresh-token-never-delivered-before-cas';

  let lostRaceReleasedPair = false;
  const lostRace = await consumeThenReleaseRefreshTokenPair(prepare, async () => {
    consumedCount += 1;
    return false;
  });
  lostRaceReleasedPair = lostRace !== null;

  let ambiguousErrorPropagated = false;
  let ambiguousErrorReleasedPair = false;
  try {
    await consumeThenReleaseRefreshTokenPair(prepare, async () => {
      consumedCount += 1;
      // Simulates D1 committing the CAS but the response being lost.
      throw new Error('synthetic ambiguous D1 transport outcome after commit');
    });
    ambiguousErrorReleasedPair = true;
  } catch (error) {
    ambiguousErrorPropagated = error instanceof Error &&
      error.message.includes('ambiguous D1 transport outcome');
  }

  let preparationFailurePropagated = false;
  let consumeAfterPreparationFailure = false;
  try {
    await consumeThenReleaseRefreshTokenPair(async () => {
      throw new Error('synthetic token preparation failure');
    }, async () => {
      consumeAfterPreparationFailure = true;
      return true;
    });
  } catch (error) {
    preparationFailurePropagated = error instanceof Error &&
      error.message.includes('token preparation failure');
  }

  let invalidPairRejected = false;
  try {
    await consumeThenReleaseRefreshTokenPair(async () => ({
      accessToken: '',
      refreshToken: 'synthetic-refresh-token',
    }), async () => true);
  } catch {
    invalidPairRejected = true;
  }

  const checks = {
    confirmedCasReleasesPair: successReleasedOnlyPair,
    lostCasRaceReleasesNoPair: !lostRaceReleasedPair,
    ambiguousWriteErrorPropagates: ambiguousErrorPropagated,
    ambiguousWriteErrorReleasesNoPair: !ambiguousErrorReleasedPair,
    preparationFailurePropagates: preparationFailurePropagated,
    preparationFailureDoesNotConsume: !consumeAfterPreparationFailure,
    malformedPairRejected: invalidPairRejected,
    preparationInvokedForThreeConsumeCasesAndMalformedPair: preparedCount === 4,
    consumeInvokedExactlyForThreePreparedPairs: consumedCount === 3,
  };

  if (!Object.values(checks).every(Boolean)) {
    throw new Error('Application refresh token release safety checks failed');
  }
  return checks;
}
