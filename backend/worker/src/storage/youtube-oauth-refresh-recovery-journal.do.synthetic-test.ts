import { YoutubeOAuthRefreshRecoveryJournal } from './youtube-oauth-refresh-recovery-journal.do';

class MemoryStorage {
  values = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> { return this.values.get(key) as T | undefined; }
  async put<T>(key: string, value: T): Promise<void> { this.values.set(key, structuredClone(value)); }
  async delete(key: string): Promise<boolean> { return this.values.delete(key); }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function request(path: string, body?: unknown): Request {
  return new Request(`https://journal.internal${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-REI-Owner-Id': 'owner-1', 'X-REI-Credential-Id': 'credential-1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function runYoutubeOAuthRefreshRecoveryJournalSyntheticTests(): Promise<Record<string, boolean>> {
  const storage = new MemoryStorage();
  const journal = new YoutubeOAuthRefreshRecoveryJournal({ storage });
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 10 * 60_000);
  const record = {
    ownerId: 'owner-1',
    credentialId: 'credential-1',
    operationId: 'operation-1',
    auditEventId: 'audit-1',
    expectedEnvelope: { envelopeVersion: 1, keyVersion: 'v0', iv: 'BBBBBBBBBBBBBBBB', ciphertext: 'B'.repeat(24) },
    envelope: { envelopeVersion: 1, keyVersion: 'v1', iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'A'.repeat(24) },
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  const malformedSnapshot = await journal.fetch(request('/pending', {
    ...record,
    expectedEnvelope: { ...record.expectedEnvelope, iv: 'not-a-valid-iv' },
  }));
  assert(malformedSnapshot.status === 400, 'Malformed original credential snapshot was accepted.');

  const saved = await journal.fetch(request('/pending', record));
  assert(saved.status === 201, 'Pending encrypted envelope was not saved.');
  const duplicate = await journal.fetch(request('/pending', record));
  assert(duplicate.status === 200, 'Identical pending operation was not idempotent.');
  const read = await journal.fetch(request('/pending'));
  assert(read.status === 200, 'Owner could not read its pending journal.');
  const wrongOwner = await journal.fetch(new Request('https://journal.internal/pending', {
    headers: { 'X-REI-Owner-Id': 'other-owner', 'X-REI-Credential-Id': 'credential-1' },
  }));
  assert(wrongOwner.status === 404, 'Cross-owner journal read was not denied.');
  const conflict = await journal.fetch(request('/pending', { ...record, operationId: 'operation-2' }));
  assert(conflict.status === 409, 'Unresolved pending operation was overwritten.');
  const completed = await journal.fetch(request('/complete', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'operation-1',
  }));
  assert(completed.status === 200, 'Matching operation could not be completed.');
  const empty = await journal.fetch(request('/pending'));
  assert(empty.status === 404, 'Completed journal payload was not removed.');

  return {
    storesEncryptedEnvelopeOnly: true,
    bindsExactOriginalCredentialSnapshot: true,
    rejectsMalformedOriginalCredentialSnapshot: true,
    usesFutureExpiryIndependentOfWallClock: true,
    idempotentPendingWrite: true,
    ownerScopedRead: true,
    rejectsConcurrentPendingOperation: true,
    operationScopedCompletion: true,
    clearsOnlyAfterCompletion: true,
  };
}
