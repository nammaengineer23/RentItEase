import { consumeYoutubeOAuthAuthorization, startYoutubeOAuthAuthorization } from './youtube-oauth-authorization-session';

export async function runYoutubeOAuthAuthorizationSessionSyntheticTests(): Promise<Record<string, boolean>> {
  const keyBytes = new Uint8Array(32).fill(7);
  const keyring = { activeVersion: 'test-v1', resolve: () => keyBytes.slice() } as never;
  type Row = { id: string; ownerId: string; stateHash: string; envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string; expiresAt: string; consumedAt: string | null };
  const rows = new Map<string, Row>();
  const repository = {
    async create(input: { id: string; ownerId: string; stateHash: string; verifierEnvelope: { envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string }; createdAt: string; expiresAt: string }) {
      if (rows.has(input.stateHash)) return false;
      rows.set(input.stateHash, { id: input.id, ownerId: input.ownerId, stateHash: input.stateHash,
        ...input.verifierEnvelope, expiresAt: input.expiresAt, consumedAt: null });
      return true;
    },
    async consume(input: { stateHash: string; ownerId: string; now: string }) {
      const row = rows.get(input.stateHash);
      if (!row || row.ownerId !== input.ownerId || row.consumedAt || Date.parse(row.expiresAt) <= Date.parse(input.now)) return null;
      row.consumedAt = input.now;
      return { id: row.id, ownerId: row.ownerId, envelopeVersion: row.envelopeVersion, keyVersion: row.keyVersion,
        iv: row.iv, ciphertext: row.ciphertext, expiresAt: row.expiresAt, consumedAt: input.now };
    },
    async consumeForCallback(input: { stateHash: string; now: string }) {
      const row = rows.get(input.stateHash);
      if (!row || row.consumedAt || Date.parse(row.expiresAt) <= Date.parse(input.now)) return null;
      row.consumedAt = input.now;
      return { id: row.id, ownerId: row.ownerId, envelopeVersion: row.envelopeVersion, keyVersion: row.keyVersion,
        iv: row.iv, ciphertext: row.ciphertext, expiresAt: row.expiresAt, consumedAt: input.now };
    },
  };
  const now = '2026-12-12T00:00:00.000Z';
  const started = await startYoutubeOAuthAuthorization({
    ownerId: 'owner-a', clientId: 'synthetic.apps.googleusercontent.com',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, repository, now, createId: () => 'session-a',
  });
  const state = new URL(started.authorizationUrl).searchParams.get('state')!;
  const stateHash = [...rows.keys()][0];
  const row = rows.get(stateHash)!;
  const checks: Record<string, boolean> = {
    persistsBeforeReturningRedirect: rows.size === 1,
    persistsHashNotRawState: stateHash !== state && /^[A-Za-z0-9_-]{43}$/.test(stateHash),
    encryptsVerifierAtRest: !row.ciphertext.includes(state) && row.ciphertext !== state,
    expiresAfterTenMinutes: Date.parse(started.expiresAt) - Date.parse(now) === 600000,
  };
  const wrongOwner = await consumeYoutubeOAuthAuthorization({ ownerId: 'owner-b', state, keyring, repository, now });
  checks.rejectsCrossOwner = wrongOwner === null;
  const consumed = await consumeYoutubeOAuthAuthorization({ ownerId: 'owner-a', state, keyring, repository, now });
  checks.returnsVerifierOnlyAfterConsume = !!consumed?.codeVerifier && consumed.codeVerifier.length === 43;
  const replay = await consumeYoutubeOAuthAuthorization({ ownerId: 'owner-a', state, keyring, repository, now });
  checks.rejectsReplay = replay === null;
  const malformed = await consumeYoutubeOAuthAuthorization({ ownerId: 'owner-a', state: 'invalid', keyring, repository, now });
  checks.rejectsMalformedState = malformed === null;

  const concurrentStarted = await startYoutubeOAuthAuthorization({
    ownerId: 'owner-a', clientId: 'synthetic.apps.googleusercontent.com',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, repository, now, createId: () => 'session-concurrent',
  });
  const concurrentState = new URL(concurrentStarted.authorizationUrl).searchParams.get('state')!;
  const concurrentResults = await Promise.all([
    consumeYoutubeOAuthAuthorization({ ownerId: 'owner-a', state: concurrentState, keyring, repository, now }),
    consumeYoutubeOAuthAuthorization({ ownerId: 'owner-a', state: concurrentState, keyring, repository, now }),
  ]);
  checks.concurrentConsumeIsOneTime = concurrentResults.filter((result) => result !== null).length === 1 &&
    concurrentResults.filter((result) => result === null).length === 1;
  if (Object.values(checks).some((value) => value !== true)) throw new Error(`YouTube OAuth orchestration failed: ${Object.entries(checks).filter(([,v])=>!v).map(([k])=>k).join(', ')}`);
  return checks;
}
