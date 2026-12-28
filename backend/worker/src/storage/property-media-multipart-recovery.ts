import type { PropertyMediaR2Bucket, PropertyMediaR2UploadedPart } from './property-media-multipart-r2';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';

export interface PropertyMediaMultipartRecoveryStore {
  claimDue(input: {
    workerId: string; now: string; leaseExpiresAt: string;
  }): Promise<PropertyMediaMultipartSession | null>;
  prepareClaimedRecovery(input: {
    sessionId: string; workerId: string; now: string;
  }): Promise<PropertyMediaMultipartSession | null>;
  listParts(sessionId: string, ownerId: string): Promise<Array<{
    partNumber: number; etag: string; byteSize: number;
  }>>;
  commitCompleted(input: {
    session: PropertyMediaMultipartSession; workerId: string; now: string;
    byteSize: number; contentType: string;
  }): Promise<boolean>;
  markAborted(input: { sessionId: string; workerId: string; now: string }): Promise<boolean>;
  scheduleRetry(input: {
    sessionId: string; workerId: string; now: string; nextAttemptAt: string; errorCode: string;
  }): Promise<boolean>;
}

export interface MultipartRecoveryResult {
  claimed: number;
  completed: number;
  aborted: number;
  retried: number;
  skipped: number;
}

export async function processPropertyMediaMultipartRecoveryBatch(input: {
  store: PropertyMediaMultipartRecoveryStore;
  bucket: PropertyMediaR2Bucket;
  now?: () => Date;
  createWorkerId?: () => string;
  batchSize?: number;
  leaseMs?: number;
  retryDelayMs?: number;
}): Promise<MultipartRecoveryResult> {
  const now = input.now ?? (() => new Date());
  const createWorkerId = input.createWorkerId ?? (() => crypto.randomUUID());
  const batchSize = Math.min(25, Math.max(1, input.batchSize ?? 10));
  const leaseMs = input.leaseMs ?? 2 * 60_000;
  const retryDelayMs = input.retryDelayMs ?? 5 * 60_000;
  const result: MultipartRecoveryResult = { claimed: 0, completed: 0, aborted: 0, retried: 0, skipped: 0 };

  for (let i = 0; i < batchSize; i++) {
    const claimTime = now();
    const workerId = createWorkerId();
    const claimed = await input.store.claimDue({
      workerId,
      now: claimTime.toISOString(),
      leaseExpiresAt: new Date(claimTime.getTime() + leaseMs).toISOString(),
    });
    if (!claimed) break;
    result.claimed++;

    const session = await input.store.prepareClaimedRecovery({
      sessionId: claimed.id, workerId, now: now().toISOString(),
    });
    if (!session) {
      result.skipped++;
      continue;
    }

    try {
      if (session.status === 'ABORTING') {
        await input.bucket.resumeMultipartUpload(session.objectKey, session.r2UploadId).abort();
        if (!await input.store.markAborted({
          sessionId: session.id, workerId, now: now().toISOString(),
        })) throw new Error('D1_ABORT_COMMIT_REJECTED');
        result.aborted++;
        continue;
      }

      if (session.status !== 'COMPLETING') {
        result.skipped++;
        continue;
      }
      const receipts = await input.store.listParts(session.id, session.ownerId);
      if (receipts.length !== session.expectedPartCount ||
          receipts.some((part, index) => part.partNumber !== index + 1) ||
          receipts.reduce((sum, part) => sum + part.byteSize, 0) !== session.expectedBytes) {
        throw new Error('MULTIPART_PART_SET_INVALID');
      }
      const parts: PropertyMediaR2UploadedPart[] = receipts.map((part) => ({
        partNumber: part.partNumber, etag: part.etag,
      }));
      let object = await input.bucket.head(session.objectKey);
      if (!object) {
        await input.bucket.resumeMultipartUpload(session.objectKey, session.r2UploadId).complete(parts);
        object = await input.bucket.head(session.objectKey);
      }
      if (!object || object.size !== session.expectedBytes || object.size > session.maxBytes ||
          object.httpMetadata?.contentType !== session.contentType) {
        throw new Error('R2_FINAL_OBJECT_VERIFICATION_FAILED');
      }
      if (!await input.store.commitCompleted({
        session, workerId, now: now().toISOString(),
        byteSize: object.size, contentType: session.contentType,
      })) throw new Error('D1_COMPLETION_COMMIT_REJECTED');
      result.completed++;
    } catch {
      const retryAt = now();
      const retryScheduled = await input.store.scheduleRetry({
        sessionId: session.id,
        workerId,
        now: retryAt.toISOString(),
        nextAttemptAt: new Date(retryAt.getTime() + retryDelayMs).toISOString(),
        errorCode: session.status === 'ABORTING'
          ? 'R2_ABORT_OR_D1_COMMIT_FAILED'
          : 'R2_COMPLETE_OR_D1_COMMIT_FAILED',
      }).catch(() => false);
      if (retryScheduled) result.retried++;
      else result.skipped++;
    }
  }
  return result;
}
