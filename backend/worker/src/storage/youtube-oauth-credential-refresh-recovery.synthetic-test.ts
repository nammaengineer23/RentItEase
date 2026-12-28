import { refreshStoredYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-service';
import { encryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import type { StoredYoutubeOAuthCredential } from './youtube-oauth-credential.d1-repository';

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function runYoutubeOAuthRefreshPersistenceRecoveryTests(): Promise<Record<string, boolean>> {
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const keyring = createYoutubeOAuthKeyring(JSON.stringify({ k1: encode(rawKey) }), 'k1');
  const now = new Date().toISOString();
  const original = await encryptYoutubeRefreshToken({
    accountId: 'credential-recovery-test', keyVersion: 'k1', rawKey,
    refreshToken: 'synthetic-original-refresh-token',
  });
  const credential: StoredYoutubeOAuthCredential = {
    id: 'credential-recovery-test', ownerId: 'owner-recovery-test',
    youtubeChannelId: 'UC-synthetic', channelTitle: 'Synthetic', envelopeVersion: 1,
    keyVersion: original.keyVersion, iv: original.iv, ciphertext: original.ciphertext,
    status: 'ACTIVE', connectedAt: now, lastRefreshedAt: null, revokedAt: null, updatedAt: now,
  };
  const resultChecks: Record<string, boolean> = {};
  try {
    let providerCalls = 0;
    let writeCalls = 0;
    const retryRepository = {
      async replaceEnvelopeWithAudit() {
        writeCalls++;
        if (writeCalls === 1) throw new Error('synthetic transient D1 failure');
        return true;
      },
      async markRefreshedWithAudit() { return true; },
      async confirmEnvelopeWithAudit() { return false; },
    };
    const retried = await refreshStoredYoutubeOAuthCredential({
      credential, keyring, repository: retryRepository, clientId: 'synthetic-client',
      clientSecret: 'synthetic-secret', now,
      refresh: async () => {
        providerCalls++;
        return { accessToken: 'synthetic-access-token', expiresIn: 3600,
          tokenType: 'Bearer' as const, rotatedRefreshToken: 'synthetic-rotated-token' };
      },
    });
    resultChecks.retriesD1WithoutRepeatingGoogleRefresh = retried.status === 'refreshed' &&
      providerCalls === 1 && writeCalls === 2;

    providerCalls = 0;
    writeCalls = 0;
    const ambiguousRepository = {
      async replaceEnvelopeWithAudit() {
        writeCalls++;
        throw new Error('synthetic response lost after D1 commit');
      },
      async markRefreshedWithAudit() { return true; },
      async confirmEnvelopeWithAudit(input: { expectedKeyVersion: string; expectedIv: string; expectedCiphertext: string; auditEventId: string }) {
        return input.expectedKeyVersion === 'k1' && input.expectedIv.length > 0 &&
          input.expectedCiphertext.length > 0 && input.auditEventId.length > 0;
      },
    };
    const confirmed = await refreshStoredYoutubeOAuthCredential({
      credential, keyring, repository: ambiguousRepository, clientId: 'synthetic-client',
      clientSecret: 'synthetic-secret', now,
      refresh: async () => {
        providerCalls++;
        return { accessToken: 'synthetic-access-token', expiresIn: 3600,
          tokenType: 'Bearer' as const, rotatedRefreshToken: 'synthetic-rotated-token' };
      },
    });
    resultChecks.ambiguousCommitConfirmedWithoutSecondProviderCall = confirmed.status === 'refreshed' &&
      providerCalls === 1 && writeCalls === 1;

    providerCalls = 0;
    writeCalls = 0;
    const unavailableRepository = {
      async replaceEnvelopeWithAudit() { writeCalls++; throw new Error('synthetic D1 unavailable'); },
      async markRefreshedWithAudit() { return true; },
      async confirmEnvelopeWithAudit() { throw new Error('synthetic D1 unavailable'); },
    };
    let failedClosed = false;
    try {
      await refreshStoredYoutubeOAuthCredential({
        credential, keyring, repository: unavailableRepository, clientId: 'synthetic-client',
        clientSecret: 'synthetic-secret', now,
        refresh: async () => {
          providerCalls++;
          return { accessToken: 'synthetic-access-token', expiresIn: 3600,
            tokenType: 'Bearer' as const, rotatedRefreshToken: 'synthetic-rotated-token' };
        },
      });
    } catch {
      failedClosed = true;
    }
    resultChecks.persistentD1FailureFailsClosedAndDoesNotRepeatProviderCall =
      failedClosed && providerCalls === 1 && writeCalls === 3;

    if (Object.values(resultChecks).some((value) => value !== true)) {
      throw new Error(`YouTube OAuth refresh persistence recovery failed: ${Object.entries(resultChecks).filter(([, value]) => !value).map(([name]) => name).join(', ')}`);
    }
    return resultChecks;
  } finally {
    keyring.destroy();
    rawKey.fill(0);
  }
}
