import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';

export type YoutubeOAuthRefreshJournalNamespace = {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
};

function journalStub(namespace: YoutubeOAuthRefreshJournalNamespace, credentialId: string) {
  if (!credentialId || credentialId.length > 256 || /[\r\n]/.test(credentialId)) {
    throw new Error('Invalid YouTube credential identity.');
  }
  // Only trusted D1 credential IDs are used to derive the per-credential object name.
  const id = namespace.idFromName(`rentitease:youtube-oauth-refresh:v1:${credentialId}`);
  return namespace.get(id);
}

async function parseResponse(response: Response): Promise<Record<string, unknown>> {
  let body: unknown;
  try { body = await response.json(); } catch { throw new Error('Recovery journal returned an invalid response.'); }
  if (!body || typeof body !== 'object') throw new Error('Recovery journal returned an invalid response.');
  return body as Record<string, unknown>;
}

export type YoutubeOAuthCredentialOperationLock = {
  operation: 'REFRESH' | 'KEY_ROTATION' | 'DISCONNECT';
  operationId: string;
  phase: 'ACQUIRED' | 'RECOVERY_ONLY' | 'ORPHANED_LOCK_REVOCATION' | 'SAFE_TO_RELEASE';
  acquiredAt: string;
};

export function createYoutubeOAuthRefreshJournalClient(namespace: YoutubeOAuthRefreshJournalNamespace) {
  return {
    async getOperationLock(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthCredentialOperationLock | null> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/operation-lock', {
        headers: { 'X-REI-Owner-Id': input.ownerId, 'X-REI-Credential-Id': input.credentialId },
      }));
      const body = await parseResponse(response);
      if (response.status === 404 && body.status === 'unlocked') return null;
      if (!response.ok || (body.operation !== 'REFRESH' && body.operation !== 'KEY_ROTATION' && body.operation !== 'DISCONNECT') ||
          typeof body.operationId !== 'string' ||
          !['ACQUIRED', 'RECOVERY_ONLY', 'ORPHANED_LOCK_REVOCATION', 'SAFE_TO_RELEASE'].includes(String(body.phase)) ||
          typeof body.acquiredAt !== 'string' || !Number.isFinite(Date.parse(body.acquiredAt))) {
        throw new Error('Could not read YouTube credential operation lock.');
      }
      return {
        operation: body.operation,
        operationId: body.operationId,
        phase: body.phase as YoutubeOAuthCredentialOperationLock['phase'],
        acquiredAt: body.acquiredAt,
      };
    },

    async acquireOperation(input: { ownerId: string; credentialId: string; operationId: string; operation: 'REFRESH' | 'KEY_ROTATION' | 'DISCONNECT' }): Promise<void> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/operation-lock/acquire', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      }));
      if (!response.ok) throw new Error('YouTube credential is busy with another operation.');
    },

    async beginOrphanedRefreshRevocation(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/operation-lock/orphaned-refresh-revocation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      }));
      if (!response.ok) throw new Error('Orphaned YouTube refresh lock is not safe to revoke.');
    },

    async markOperationRecoveryOnly(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/operation-lock/recovery-only', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      }));
      if (!response.ok) throw new Error('Could not authorize YouTube credential recovery-only operation.');
    },

    async markOperationSafeToRelease(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/operation-lock/safe-to-release', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      }));
      if (!response.ok) throw new Error('Could not confirm YouTube credential operation is safe to release.');
    },

    async releaseOperation(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/operation-lock/release', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      }));
      if (!response.ok) throw new Error('Could not release YouTube credential operation lock.');
    },

    async getPending(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthRefreshJournalRecord | null> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request('https://journal.internal/pending', {
        headers: { 'X-REI-Owner-Id': input.ownerId, 'X-REI-Credential-Id': input.credentialId },
      }));
      const body = await parseResponse(response);
      if (response.status === 404 && (body.status === 'empty' || body.status === 'expired' || body.error === 'not_found')) return null;
      if (!response.ok) throw new Error('Could not read YouTube refresh recovery journal.');
      const record = body.record;
      if (!record || typeof record !== 'object') throw new Error('Recovery journal record is missing.');
      return record as YoutubeOAuthRefreshJournalRecord;
    },

    async savePending(record: Omit<YoutubeOAuthRefreshJournalRecord, 'version' | 'status'>): Promise<void> {
      const response = await journalStub(namespace, record.credentialId).fetch(new Request('https://journal.internal/pending', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      }));
      if (!response.ok) throw new Error('Could not durably store YouTube refresh recovery journal.');
    },

    async complete(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      await this.transition('/complete', input);
    },

    async markConflict(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      await this.transition('/conflict', input);
    },

    async invalidate(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      await this.transition('/invalidate', input);
    },

    async transition(path: string, input: { ownerId: string; credentialId: string; operationId: string }): Promise<void> {
      const response = await journalStub(namespace, input.credentialId).fetch(new Request(`https://journal.internal${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }));
      if (!response.ok) throw new Error('Could not update YouTube refresh recovery journal.');
    },
  };
}
