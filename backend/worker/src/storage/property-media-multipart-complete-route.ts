import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import type { PropertyMediaR2Bucket, PropertyMediaR2UploadedPart } from './property-media-multipart-r2';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type PartReceipt = { partNumber: number; etag: string; byteSize: number };
export interface MultipartCompleteStore {
  findOwned(sessionId: string, ownerId: string): Promise<PropertyMediaMultipartSession | null>;
  hasCompletePartSet(sessionId: string, ownerId: string): Promise<boolean>;
  listParts(sessionId: string, ownerId: string): Promise<PartReceipt[]>;
  transition(input: { sessionId: string; ownerId: string; from: PropertyMediaMultipartSession['status'][]; to: 'COMPLETING'; now: string }): Promise<boolean>;
  claimDue(input: { workerId: string; now: string; leaseExpiresAt: string; sessionId: string }): Promise<PropertyMediaMultipartSession | null>;
  scheduleRetry(input: { sessionId: string; workerId: string; now: string; nextAttemptAt: string; errorCode: string }): Promise<boolean>;
  /** Must atomically persist the media row, complete the upload intent, and mark this leased session COMPLETED in one D1 batch. */
  commitCompleted(input: {
    session: PropertyMediaMultipartSession; workerId: string; now: string;
    byteSize: number; contentType: string;
  }): Promise<boolean>;
}

function fail(message: string): never { throw new ApiError('conflict', message); }

export function createPropertyMediaMultipartCompleteHandler(input: {
  store: MultipartCompleteStore;
  bucket: PropertyMediaR2Bucket;
  now?: () => Date;
  createWorkerId?: () => string;
  leaseMs?: number;
  retryDelayMs?: number;
}) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (!['USER', 'OWNER', 'ADMIN'].includes(user.role)) {
      throw new ApiError('forbidden', 'This account cannot complete property media uploads.');
    }
    const propertyId = context.req.param('id');
    const sessionId = context.req.param('sessionId');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId) || !/^[A-Za-z0-9_-]{16,64}$/.test(sessionId)) {
      throw new ApiError('not_found', 'Upload session not found.');
    }
    const session = await input.store.findOwned(sessionId, user.id);
    if (!session || session.propertyId !== propertyId) throw new ApiError('not_found', 'Upload session not found.');
    if (session.status === 'COMPLETED') {
      return context.json({ success: true, alreadyCompleted: true, uploadSessionId: session.id }, 200);
    }
    const now = (input.now ?? (() => new Date()))();
    if (session.status === 'UPLOADING') {
      if (Date.parse(session.expiresAt) <= now.getTime()) fail('Upload session has expired.');
      if (!(await input.store.hasCompletePartSet(session.id, user.id))) {
        fail('Multipart upload is missing one or more valid part receipts.');
      }
      if (!(await input.store.transition({
        sessionId: session.id, ownerId: user.id, from: ['UPLOADING'], to: 'COMPLETING', now: now.toISOString(),
      }))) fail('Upload session is already being completed.');
    } else if (session.status === 'FAILED') {
      // Never infer the intended R2 operation from FAILED alone.
      if (session.recoveryAction !== 'COMPLETE') fail('This failed session is not eligible for completion retry.');
      // Resume a durable completion retry only after its backoff expires; claimDue enforces nextAttemptAt.
      if (!(await input.store.transition({
        sessionId: session.id, ownerId: user.id, from: ['FAILED'], to: 'COMPLETING', now: now.toISOString(),
      }))) fail('Upload session is already being completed.');
    } else if (session.status !== 'COMPLETING') {
      fail('Upload session cannot be completed in its current state.');
    }

    const workerId = (input.createWorkerId ?? (() => crypto.randomUUID()))();
    const leaseMs = input.leaseMs ?? 2 * 60_000;
    const leaseExpiresAt = new Date(now.getTime() + leaseMs);
    const claimed = await input.store.claimDue({
      workerId, now: now.toISOString(), leaseExpiresAt: leaseExpiresAt.toISOString(), sessionId: session.id,
    });
    if (!claimed) fail('Upload completion is already running or awaiting retry.');
    const receipts = await input.store.listParts(session.id, user.id);
    if (receipts.length !== claimed.expectedPartCount ||
        receipts.some((part, index) => part.partNumber !== index + 1)) {
      fail('Multipart part receipts are incomplete or out of order.');
    }
    const parts: PropertyMediaR2UploadedPart[] = receipts.map((part) => ({
      partNumber: part.partNumber, etag: part.etag,
    }));

    try {
      // A completed object is the recovery signal for a crash after R2 completion but before D1 commit.
      let object = await input.bucket.head(claimed.objectKey);
      if (!object) {
        await input.bucket.resumeMultipartUpload(claimed.objectKey, claimed.r2UploadId).complete(parts);
        object = await input.bucket.head(claimed.objectKey);
      }
      if (!object || object.size !== claimed.expectedBytes || object.size > claimed.maxBytes ||
          object.httpMetadata?.contentType !== claimed.contentType) {
        throw new Error('R2_FINAL_OBJECT_VERIFICATION_FAILED');
      }
      const committed = await input.store.commitCompleted({
        session: claimed, workerId, now: (input.now ?? (() => new Date()))().toISOString(),
        byteSize: object.size, contentType: claimed.contentType,
      });
      if (!committed) throw new Error('D1_COMPLETION_COMMIT_REJECTED');
      return context.json({
        success: true, uploadSessionId: claimed.id, mediaKind: claimed.mediaKind,
        byteSize: object.size, contentType: claimed.contentType,
      }, 200);
    } catch {
      const retryNow = (input.now ?? (() => new Date()))();
      await input.store.scheduleRetry({
        sessionId: claimed.id, workerId, now: retryNow.toISOString(),
        nextAttemptAt: new Date(retryNow.getTime() + (input.retryDelayMs ?? 5 * 60_000)).toISOString(),
        errorCode: 'R2_COMPLETE_OR_D1_COMMIT_FAILED',
      }).catch(() => false);
      throw new ApiError('internal_error', 'Upload completion could not be verified yet. The session is retained for safe recovery.');
    }
  };
}
