import { D1PasswordResetRepository } from './password-reset.d1-repository';

interface TestStatement {
  bind(...values: unknown[]): TestStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
interface TestD1Database {
  prepare(query: string): TestStatement;
}

export async function runD1PasswordResetRepositoryIntegrationTests(
  db: TestD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID().replace(/-/g, '');
  const userA = `reset-user-a-${suffix}`;
  const userB = `reset-user-b-${suffix}`;
  const userC = `reset-user-c-${suffix}`;
  const digestOld = `old-${suffix}`;
  const digestCollision = `collision-${suffix}`;
  const digestExpired = `expired-${suffix}`;
  const digestRace = `race-${suffix}`;
  const now = new Date('2026-12-07T06:00:00.000Z');
  const repo = new D1PasswordResetRepository(db as never);
  const createdUsers: string[] = [];
  const createdTokens: string[] = [];
  const createdSessions: string[] = [];
  const results: Record<string, boolean> = {};
  const addUser = async (id: string, email: string, passwordHash: string) => {
    await db.prepare(
      'INSERT INTO "User" ("id","fullName","email","passwordHash","updatedAt") VALUES (?,?,?,?,?)',
    ).bind(id, 'Synthetic Reset User', email, passwordHash, now.toISOString()).run();
    createdUsers.push(id);
  };
  const addToken = async (id: string, token: string, userId: string, expiresAt: Date) => {
    await db.prepare(
      'INSERT INTO "PasswordResetToken" ("id","token","userId","expiresAt") VALUES (?,?,?,?)',
    ).bind(id, token, userId, expiresAt.toISOString()).run();
    createdTokens.push(id);
  };
  const addSession = async (id: string, userId: string) => {
    await db.prepare(
      'INSERT INTO "RefreshToken" ("id","expiresAt","userId","hashedToken") VALUES (?,?,?,?)',
    ).bind(id, new Date(now.getTime() + 86400000).toISOString(), userId, `hash-${id}`).run();
    createdSessions.push(id);
  };
  try {
    await addUser(userA, `a-${suffix}@example.invalid`, 'old-hash-a');
    await addUser(userB, `b-${suffix}@example.invalid`, 'old-hash-b');
    await addUser(userC, `c-${suffix}@example.invalid`, 'old-hash-c');
    const recipient = await repo.findRecipientByNormalizedEmail(`a-${suffix}@example.invalid`);
    results.recipientLookupUsesCanonicalUser = recipient?.id === userA &&
      recipient.email === `a-${suffix}@example.invalid` && recipient.canResetPassword;

    await addToken(`token-old-${suffix}`, digestOld, userA, new Date(now.getTime() + 3600000));
    await addToken(`token-collision-${suffix}`, digestCollision, userB, new Date(now.getTime() + 3600000));
    let replacementFailed = false;
    try {
      await repo.replaceResetToken({
        userId: userA,
        tokenHash: digestCollision,
        expiresAt: new Date(now.getTime() + 3600000),
      });
    } catch {
      replacementFailed = true;
    }
    const preserved = await repo.findValidResetToken(digestOld, now);
    results.failedReplacementRollsBackPriorTokenDelete = replacementFailed &&
      preserved?.userId === userA;
    const oldCount = await db.prepare(
      'SELECT COUNT(*) AS count FROM "PasswordResetToken" WHERE "userId" = ?',
    ).bind(userA).first<{count:number}>();
    results.replacementFailureLeavesSinglePriorToken = oldCount?.count === 1;

    const replacementDigest = `replacement-${suffix}`;
    await repo.replaceResetToken({
      userId: userA,
      tokenHash: replacementDigest,
      expiresAt: new Date(now.getTime() + 3600000),
    });
    results.successfulReplacementStoresOnlyDigest = Boolean(
      await repo.findValidResetToken(replacementDigest, now),
    ) && !(await repo.findValidResetToken(digestOld, now));

    await addToken(`token-expired-${suffix}`, digestExpired, userC, now);
    results.strictExpiryBoundaryRejected = await repo.findValidResetToken(digestExpired, now) === null;

    await addToken(`token-race-${suffix}`, digestRace, userC, new Date(now.getTime() + 3600000));
    await addSession(`session-c-${suffix}`, userC);
    await addSession(`session-a-${suffix}`, userA);
    const raceInput = { tokenHash: digestRace, newPasswordHash: 'new-hash-c', now };
    const race = await Promise.all([
      repo.consumeResetAndRevokeSessions(raceInput),
      repo.consumeResetAndRevokeSessions(raceInput),
    ]);
    results.concurrentConsumptionHasExactlyOneWinner =
      race.filter((x) => x.status === 'consumed').length === 1 &&
      race.filter((x) => x.status === 'invalid_or_expired').length === 1;
    const userCRow = await db.prepare(
      'SELECT passwordHash FROM "User" WHERE id = ?',
    ).bind(userC).first<{passwordHash:string}>();
    const remainingToken = await repo.findValidResetToken(digestRace, now);
    const cSessions = await db.prepare(
      'SELECT COUNT(*) AS count FROM "RefreshToken" WHERE userId = ?',
    ).bind(userC).first<{count:number}>();
    const aSessions = await db.prepare(
      'SELECT COUNT(*) AS count FROM "RefreshToken" WHERE userId = ?',
    ).bind(userA).first<{count:number}>();
    results.winnerUpdatesPasswordAndConsumesToken = userCRow?.passwordHash === 'new-hash-c' &&
      remainingToken === null;
    results.winnerRevokesOnlyOwningUsersSessions = cSessions?.count === 0 && aSessions?.count === 1;
    const replay = await repo.consumeResetAndRevokeSessions({
      tokenHash: digestRace,
      newPasswordHash: 'replay-hash',
      now,
    });
    results.consumedTokenCannotBeReplayed = replay.status === 'invalid_or_expired';
    return results;
  } finally {
    for (const id of createdTokens) {
      await db.prepare('DELETE FROM "PasswordResetToken" WHERE id = ?').bind(id).run().catch(() => undefined);
    }
    for (const token of [digestOld, digestCollision, digestExpired, digestRace, `replacement-${suffix}`]) {
      await db.prepare('DELETE FROM "PasswordResetToken" WHERE token = ?').bind(token).run().catch(() => undefined);
    }
    for (const id of createdSessions) {
      await db.prepare('DELETE FROM "RefreshToken" WHERE id = ?').bind(id).run().catch(() => undefined);
    }
    for (const id of createdUsers) {
      await db.prepare('DELETE FROM "User" WHERE id = ?').bind(id).run().catch(() => undefined);
    }
  }
}
