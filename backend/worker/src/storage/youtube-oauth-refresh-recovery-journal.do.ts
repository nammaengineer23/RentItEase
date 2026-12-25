import type { EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';

const JOURNAL_KEY = 'youtube-oauth-refresh-pending:v1';
const OPERATION_LOCK_KEY = 'youtube-oauth-credential-operation-lock:v1';
const MAX_RECORD_BYTES = 48_000;
const MAX_ID_LENGTH = 256;

type JournalStatus = 'PENDING' | 'COMPLETED' | 'INVALIDATED' | 'CONFLICTED' | 'EXPIRED_NEEDS_REAUTH';
type CredentialOperationLock = { ownerId: string; credentialId: string; operationId: string; operation: 'REFRESH' | 'KEY_ROTATION' | 'DISCONNECT'; phase: 'ACQUIRED' | 'RECOVERY_ONLY' | 'ORPHANED_LOCK_REVOCATION' | 'SAFE_TO_RELEASE'; acquiredAt: string };

export type YoutubeOAuthRefreshJournalRecord = {
  version: 1;
  ownerId: string;
  credentialId: string;
  operationId: string;
  auditEventId: string;
  /** Exact D1 credential version observed before the provider refresh. */
  expectedEnvelope: EncryptedYoutubeRefreshToken;
  envelope: EncryptedYoutubeRefreshToken;
  createdAt: string;
  expiresAt: string;
  status: JournalStatus;
};

interface JournalStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}
interface JournalState { storage: JournalStorage; }

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 &&
    value.length <= MAX_ID_LENGTH && !/[\r\n]/.test(value);
}
function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
function validEnvelope(value: unknown): value is EncryptedYoutubeRefreshToken {
  if (!value || typeof value !== 'object') return false;
  const envelope = value as Record<string, unknown>;
  return envelope.envelopeVersion === 1 &&
    typeof envelope.keyVersion === 'string' &&
    /^[A-Za-z0-9._-]{1,64}$/.test(envelope.keyVersion) &&
    typeof envelope.iv === 'string' && envelope.iv.length === 16 &&
    /^[A-Za-z0-9+/]{16}$/.test(envelope.iv) &&
    typeof envelope.ciphertext === 'string' &&
    envelope.ciphertext.length >= 24 && envelope.ciphertext.length <= 32_768 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext);
}
function validateOperationLock(value: unknown): value is CredentialOperationLock {
  if (!value || typeof value !== 'object') return false;
  const lock = value as Record<string, unknown>;
  return validId(lock.ownerId) && validId(lock.credentialId) &&
    validId(lock.operationId) &&
    (lock.operation === 'REFRESH' || lock.operation === 'KEY_ROTATION' || lock.operation === 'DISCONNECT') &&
    (lock.phase === 'ACQUIRED' || lock.phase === 'RECOVERY_ONLY' ||
      lock.phase === 'ORPHANED_LOCK_REVOCATION' || lock.phase === 'SAFE_TO_RELEASE') &&
    validTimestamp(lock.acquiredAt);
}
function validateRecord(value: unknown): value is YoutubeOAuthRefreshJournalRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.version !== 1 || !validId(record.ownerId) ||
      !validId(record.credentialId) || !validId(record.operationId) ||
      !validId(record.auditEventId) || !validEnvelope(record.expectedEnvelope) ||
      !validEnvelope(record.envelope) ||
      !validTimestamp(record.createdAt) || !validTimestamp(record.expiresAt) ||
      !['PENDING', 'COMPLETED', 'INVALIDATED', 'CONFLICTED', 'EXPIRED_NEEDS_REAUTH'].includes(String(record.status))) {
    return false;
  }
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= MAX_RECORD_BYTES;
}
function response(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'Pragma': 'no-cache' },
  });
}

/**
 * Private, credential-scoped journal for encrypted provider-rotated refresh tokens.
 * This class deliberately exposes no public Worker route; callers use a namespace stub.
 * The namespace ID must be derived by the trusted Worker from credentialId, never supplied
 * as an owner-controlled Durable Object name.
 */
export class YoutubeOAuthRefreshRecoveryJournal {
  private serial: Promise<void> = Promise.resolve();

  constructor(private readonly state: JournalState) {}

  fetch(request: Request): Promise<Response> {
    const result = this.serial.then(() => this.handle(request));
    this.serial = result.then(() => undefined, () => undefined);
    return result;
  }

  private async handle(request: Request): Promise<Response> {
    if (request.method === 'GET' && new URL(request.url).pathname === '/pending') {
      const ownerId = request.headers.get('X-REI-Owner-Id') ?? '';
      const credentialId = request.headers.get('X-REI-Credential-Id') ?? '';
      if (!validId(ownerId) || !validId(credentialId)) return response(400, { error: 'invalid_request' });
      const record = await this.state.storage.get<unknown>(JOURNAL_KEY);
      if (record === undefined) return response(404, { status: 'empty' });
      if (!validateRecord(record)) return response(500, { error: 'journal_corrupt' });
      if (record.ownerId !== ownerId || record.credentialId !== credentialId) {
        return response(404, { error: 'not_found' });
      }
      if (Date.parse(record.expiresAt) <= Date.now() && record.status === 'PENDING') {
        const expired = { ...record, status: 'EXPIRED_NEEDS_REAUTH' as const };
        await this.state.storage.put(JOURNAL_KEY, expired);
        return response(200, { record: expired, status: 'expired_needs_reauth' });
      }
      return response(200, { record });
    }

    const path = new URL(request.url).pathname;
    if (request.method === 'GET' && path === '/operation-lock') {
      const ownerId = request.headers.get('X-REI-Owner-Id') ?? '';
      const credentialId = request.headers.get('X-REI-Credential-Id') ?? '';
      if (!validId(ownerId) || !validId(credentialId)) return response(400, { error: 'invalid_request' });
      const lock = await this.state.storage.get<unknown>(OPERATION_LOCK_KEY);
      if (lock === undefined) return response(404, { status: 'unlocked' });
      if (!validateOperationLock(lock)) return response(500, { error: 'operation_lock_corrupt' });
      if (lock.ownerId !== ownerId || lock.credentialId !== credentialId) return response(404, { status: 'unlocked' });
      return response(200, { operation: lock.operation, operationId: lock.operationId, phase: lock.phase, acquiredAt: lock.acquiredAt });
    }
    if (request.method !== 'POST') return response(405, { error: 'method_not_allowed' });
    let body: unknown;
    try {
      const raw = await request.text();
      if (raw.length > MAX_RECORD_BYTES) return response(413, { error: 'payload_too_large' });
      body = JSON.parse(raw);
    } catch {
      return response(400, { error: 'invalid_json' });
    }
    if (!body || typeof body !== 'object') return response(400, { error: 'invalid_request' });
    const input = body as Record<string, unknown>;
    const action = new URL(request.url).pathname;

    if (action === '/operation-lock/acquire' || action === '/operation-lock/release' || action === '/operation-lock/safe-to-release' || action === '/operation-lock/recovery-only' || action === '/operation-lock/orphaned-refresh-revocation') {
      const ownerId = input.ownerId;
      const credentialId = input.credentialId;
      const operationId = input.operationId;
      if (!validId(ownerId) || !validId(credentialId) || !validId(operationId)) {
        return response(400, { error: 'invalid_request' });
      }
      if (action.endsWith('/acquire')) {
        const operation = input.operation;
        if (operation !== 'REFRESH' && operation !== 'KEY_ROTATION' && operation !== 'DISCONNECT') return response(400, { error: 'invalid_operation' });
        const current = await this.state.storage.get<unknown>(OPERATION_LOCK_KEY);
        if (current !== undefined) {
          if (!validateOperationLock(current)) return response(500, { error: 'operation_lock_corrupt' });
          if (current.ownerId === ownerId && current.credentialId === credentialId &&
              current.operationId === operationId && current.operation === operation) {
            // Idempotent acquisition is valid only while the operation is still
            // active. Once marked safe, the same operation ID must not reopen
            // work under a lock that is waiting to be released.
            if (current.phase !== 'ACQUIRED') {
              return response(409, { error: 'operation_already_safe_to_release' });
            }
            return response(200, { status: 'already_acquired' });
          }
          return response(409, { error: 'credential_operation_locked' });
        }
        // A durable unresolved refresh journal is itself a serialization barrier.
        // This also protects the credential if the lock record was lost or corrupted
        // after Google rotated the provider token.
        const pending = await this.state.storage.get<unknown>(JOURNAL_KEY);
        if (pending !== undefined) {
          if (!validateRecord(pending)) return response(500, { error: 'journal_corrupt' });
          if (pending.ownerId !== ownerId || pending.credentialId !== credentialId) {
            return response(409, { error: 'journal_identity_conflict' });
          }
          if (pending.status === 'PENDING' || pending.status === 'CONFLICTED' ||
              pending.status === 'EXPIRED_NEEDS_REAUTH') {
            // A lost lock may be reconstructed only for the exact pending
            // REFRESH operation. Its caller must immediately transition to
            // RECOVERY_ONLY; this does not authorize another provider call.
            const matchingRefreshRecovery = operation === 'REFRESH' &&
              pending.status === 'PENDING' &&
              pending.operationId === operationId;
            if (!matchingRefreshRecovery) {
              return response(409, { error: 'unresolved_refresh_journal' });
            }
          }
        }
        const lock: CredentialOperationLock = { ownerId, credentialId, operationId, operation, phase: 'ACQUIRED', acquiredAt: new Date().toISOString() };
        await this.state.storage.put(OPERATION_LOCK_KEY, lock);
        return response(201, { status: 'acquired' });
      }
      const current = await this.state.storage.get<unknown>(OPERATION_LOCK_KEY);
      if (current !== undefined && !validateOperationLock(current)) {
        return response(500, { error: 'operation_lock_corrupt' });
      }
      if (!current || current.ownerId !== ownerId || current.credentialId !== credentialId ||
          current.operationId !== operationId) return response(409, { error: 'lock_owner_mismatch' });
      if (action.endsWith('/orphaned-refresh-revocation')) {
        if (current.operation !== 'REFRESH' || current.phase !== 'ACQUIRED') {
          return response(409, { error: 'orphaned_refresh_lock_required' });
        }
        // The Durable Object serializes this check with every journal write.
        // Any journal value, including corrupt/expired records, blocks destructive recovery.
        const pending = await this.state.storage.get<unknown>(JOURNAL_KEY);
        if (pending !== undefined) {
          if (!validateRecord(pending)) return response(500, { error: 'journal_corrupt' });
          return response(409, { error: 'refresh_journal_present' });
        }
        await this.state.storage.put(OPERATION_LOCK_KEY, { ...current, phase: 'ORPHANED_LOCK_REVOCATION' });
        return response(200, { status: 'orphaned_refresh_revocation' });
      }
      if (action.endsWith('/recovery-only')) {
        if (current.operation !== 'REFRESH') return response(409, { error: 'recovery_requires_refresh_lock' });
        if (current.phase === 'SAFE_TO_RELEASE') return response(409, { error: 'operation_already_safe_to_release' });
        const pending = await this.state.storage.get<unknown>(JOURNAL_KEY);
        if (pending === undefined) return response(409, { error: 'pending_refresh_journal_required' });
        if (!validateRecord(pending)) return response(500, { error: 'journal_corrupt' });
        if (pending.ownerId !== ownerId || pending.credentialId !== credentialId ||
            pending.operationId !== operationId) return response(409, { error: 'journal_operation_mismatch' });
        if (pending.status !== 'PENDING') return response(409, { error: 'journal_not_recoverable' });
        // This phase is a durable instruction to perform D1/journal recovery only.
        // It must never be interpreted as permission to call Google's refresh endpoint.
        if (current.phase === 'RECOVERY_ONLY') return response(200, { status: 'already_recovery_only' });
        await this.state.storage.put(OPERATION_LOCK_KEY, { ...current, phase: 'RECOVERY_ONLY' });
        return response(200, { status: 'recovery_only' });
      }
      if (action.endsWith('/safe-to-release')) {
        // Never permit a caller to release the serialization lock while an
        // unresolved provider-rotation journal still holds the only durable
        // copy of a replacement refresh token.
        const pending = await this.state.storage.get<unknown>(JOURNAL_KEY);
        if (pending !== undefined) {
          if (!validateRecord(pending)) return response(500, { error: 'journal_corrupt' });
          if (pending.ownerId !== ownerId || pending.credentialId !== credentialId) {
            return response(409, { error: 'journal_identity_conflict' });
          }
          if (pending.status === 'PENDING' || pending.status === 'CONFLICTED' ||
              pending.status === 'EXPIRED_NEEDS_REAUTH') {
            return response(409, { error: 'unresolved_refresh_journal' });
          }
        }
        await this.state.storage.put(OPERATION_LOCK_KEY, { ...current, phase: 'SAFE_TO_RELEASE' });
        return response(200, { status: 'safe_to_release' });
      }
      if (current.phase !== 'SAFE_TO_RELEASE') {
        return response(409, { error: 'operation_not_safe_to_release' });
      }
      await this.state.storage.delete(OPERATION_LOCK_KEY);
      return response(200, { status: 'released' });
    }

    if (action === '/pending') {
      const record = { ...input, version: 1, status: 'PENDING' } as unknown;
      if (!validateRecord(record)) return response(400, { error: 'invalid_record' });
      const operationLock = await this.state.storage.get<unknown>(OPERATION_LOCK_KEY);
      if (operationLock === undefined || !validateOperationLock(operationLock) ||
          operationLock.ownerId !== input.ownerId || operationLock.credentialId !== input.credentialId ||
          operationLock.operationId !== input.operationId || operationLock.operation !== 'REFRESH' ||
          operationLock.phase !== 'ACQUIRED') {
        return response(409, { error: 'matching_active_refresh_lock_required' });
      }
      const current = await this.state.storage.get<unknown>(JOURNAL_KEY);
      if (current !== undefined) {
        if (!validateRecord(current)) return response(500, { error: 'journal_corrupt' });
        if (current.ownerId !== record.ownerId || current.credentialId !== record.credentialId) {
          return response(409, { error: 'identity_conflict' });
        }
        if (current.operationId === record.operationId &&
            JSON.stringify(current.expectedEnvelope) === JSON.stringify(record.expectedEnvelope) &&
            JSON.stringify(current.envelope) === JSON.stringify(record.envelope) &&
            current.auditEventId === record.auditEventId) {
          return response(200, { status: 'already_pending' });
        }
        if (current.status === 'PENDING' || current.status === 'CONFLICTED' || current.status === 'EXPIRED_NEEDS_REAUTH') {
          return response(409, { error: 'pending_operation_exists' });
        }
      }
      await this.state.storage.put(JOURNAL_KEY, record);
      return response(201, { status: 'pending' });
    }

    if (action === '/complete' || action === '/invalidate' || action === '/conflict') {
      const ownerId = input.ownerId;
      const credentialId = input.credentialId;
      const operationId = input.operationId;
      if (!validId(ownerId) || !validId(credentialId) || !validId(operationId)) {
        return response(400, { error: 'invalid_request' });
      }
      const current = await this.state.storage.get<unknown>(JOURNAL_KEY);
      if (current === undefined) return response(404, { error: 'not_found' });
      if (!validateRecord(current)) return response(500, { error: 'journal_corrupt' });
      if (current.ownerId !== ownerId || current.credentialId !== credentialId ||
          current.operationId !== operationId) return response(404, { error: 'not_found' });
      if (Date.parse(current.expiresAt) <= Date.now()) {
        if (action === '/invalidate') {
          await this.state.storage.delete(JOURNAL_KEY);
          return response(200, { status: 'invalidated' });
        }
        if (current.status === 'PENDING') {
          await this.state.storage.put(JOURNAL_KEY, { ...current, status: 'EXPIRED_NEEDS_REAUTH' });
        }
        if (action === '/conflict') {
          await this.state.storage.put(JOURNAL_KEY, { ...current, status: 'CONFLICTED' });
          return response(200, { status: 'conflicted' });
        }
        return response(409, { error: 'journal_expired_needs_reauth' });
      }
      if (action === '/complete' || action === '/invalidate') {
        await this.state.storage.delete(JOURNAL_KEY);
        return response(200, { status: action === '/complete' ? 'completed' : 'invalidated' });
      }
      const conflicted = { ...current, status: 'CONFLICTED' as const };
      await this.state.storage.put(JOURNAL_KEY, conflicted);
      return response(200, { status: 'conflicted' });
    }
    return response(404, { error: 'not_found' });
  }
}
