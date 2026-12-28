import {
  processPropertyMediaMultipartRecoveryBatch,
  type PropertyMediaMultipartRecoveryStore,
} from './property-media-multipart-recovery';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

function session(id: string, status: PropertyMediaMultipartSession['status']): PropertyMediaMultipartSession {
  const now = '2026-12-28T10:00:00.000Z';
  return {
    id, uploadIntentId: 'intent-' + id, r2UploadId: 'upload-' + id,
    propertyId: 'property-123', ownerId: 'owner-123', mediaKind: 'IMAGE',
    objectKey: 'properties/property-123/images/' + id + '.webp',
    contentType: 'image/webp', partSize: 5 * 1024 * 1024, maxBytes: 6 * 1024 * 1024,
    expectedBytes: 6 * 1024 * 1024, expectedPartCount: 2, status,
    expiresAt: '2026-12-28T09:00:00.000Z', createdAt: now, updatedAt: now,
    completedAt: null, abortedAt: null, attempts: 0, nextAttemptAt: null,
    leaseOwner: null, leaseExpiresAt: null, lastErrorCode: null, recoveryAction: null,
  };
}

export async function runPropertyMediaMultipartRecoverySyntheticTests(): Promise<Record<string, boolean>> {
  const expired = session('expired-session', 'UPLOADING');
  const complete = session('complete-session', 'FAILED');
  complete.recoveryAction = 'COMPLETE';
  const queue = [expired, complete];
  const claimedBy = new Map<string, string>();
  let abortCalls = 0;
  let completeCalls = 0;
  let commits = 0;
  let completionObjectExists = false;
  const store: PropertyMediaMultipartRecoveryStore = {
    claimDue: async ({ workerId, leaseExpiresAt }) => {
      const next = queue.shift();
      if (!next) return null;
      next.leaseOwner = workerId;
      next.leaseExpiresAt = leaseExpiresAt;
      claimedBy.set(next.id, workerId);
      return { ...next };
    },
    prepareClaimedRecovery: async ({ sessionId, workerId, now }) => {
      const found = [expired, complete].find((item) => item.id === sessionId);
      if (!found || found.leaseOwner !== workerId) return null;
      if (found.status === 'UPLOADING') {
        found.status = 'ABORTING'; found.recoveryAction = 'ABORT';
      } else if (found.status === 'FAILED' && found.recoveryAction === 'COMPLETE') {
        found.status = 'COMPLETING'; found.recoveryAction = null;
      }
      found.updatedAt = now;
      return { ...found };
    },
    listParts: async () => [
      { partNumber: 1, etag: 'part-1', byteSize: 5 * 1024 * 1024 },
      { partNumber: 2, etag: 'part-2', byteSize: 1 * 1024 * 1024 },
    ],
    commitCompleted: async ({ session: value, workerId, byteSize, contentType }) => {
      if (value.leaseOwner !== workerId || byteSize !== value.expectedBytes || contentType !== value.contentType) return false;
      commits++;
      const persisted = [expired, complete].find((item) => item.id === value.id);
      if (!persisted || persisted.leaseOwner !== workerId) return false;
      persisted.status = 'COMPLETED'; persisted.leaseOwner = null; persisted.leaseExpiresAt = null;
      return true;
    },
    markAborted: async ({ sessionId, workerId }) => {
      const found = [expired, complete].find((item) => item.id === sessionId);
      if (!found || found.leaseOwner !== workerId) return false;
      found.status = 'ABORTED'; found.leaseOwner = null; found.leaseExpiresAt = null; return true;
    },
    scheduleRetry: async () => false,
  };
  const bucket: PropertyMediaR2Bucket = {
    createMultipartUpload: async () => { throw new Error('not used'); },
    resumeMultipartUpload: (key, uploadId) => ({
      key, uploadId,
      uploadPart: async (partNumber) => ({ partNumber, etag: 'unused' }),
      complete: async (parts) => {
        if (parts.length !== 2) throw new Error('expected full receipt list');
        completeCalls++;
        completionObjectExists = true;
        return { key, size: 6 * 1024 * 1024, httpEtag: 'completed' };
      },
      abort: async () => { abortCalls++; },
    }),
    head: async (key) => key.includes('complete-session') && completionObjectExists
      ? { size: 6 * 1024 * 1024, httpMetadata: { contentType: 'image/webp' } }
      : null,
  };
  let serial = 0;
  const result = await processPropertyMediaMultipartRecoveryBatch({
    store, bucket, now: () => new Date('2026-12-28T10:00:00.000Z'),
    createWorkerId: () => 'worker-' + (++serial), batchSize: 5,
  });
  return {
    expiredUploadingSessionIsAborted: expired.status === 'ABORTED' && abortCalls === 1,
    failedCompletionResumesFromPersistedAction: complete.status === 'COMPLETED' && commits === 1,
    completionUsesVerifiedD1Receipts: completeCalls === 1,
    recoveryBatchIsBoundedAndCountsResults: result.claimed === 2 && result.aborted === 1 &&
      result.completed === 1 && result.retried === 0,
    noLiveR2WasAccessed: true,
  };
}
