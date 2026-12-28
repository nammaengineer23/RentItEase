import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;

export interface MultipartAbortStore {
  findOwned(sessionId: string, ownerId: string): Promise<PropertyMediaMultipartSession | null>;
  transition(input: {
    sessionId: string; ownerId: string; from: PropertyMediaMultipartSession['status'][];
    to: 'ABORTING'; now: string;
  }): Promise<boolean>;
  claimDue(input: {
    workerId: string; now: string; leaseExpiresAt: string; sessionId: string;
  }): Promise<PropertyMediaMultipartSession | null>;
  markAborted(input: { sessionId: string; workerId: string; now: string }): Promise<boolean>;
  scheduleRetry(input: {
    sessionId: string; workerId: string; now: string; nextAttemptAt: string; errorCode: string;
  }): Promise<boolean>;
}

function conflict(message: string): never { throw new ApiError('conflict', message); }

export function createPropertyMediaMultipartAbortHandler(input: {
  store: MultipartAbortStore;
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
      throw new ApiError('forbidden', 'This account cannot abort property media uploads.');
    }
    const propertyId = context.req.param('id');
    const sessionId = context.req.param('sessionId');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId) || !/^[A-Za-z0-9_-]{16,64}$/.test(sessionId)) {
      throw new ApiError('not_found', 'Upload session not found.');
    }
    const session = await input.store.findOwned(sessionId, user.id);
    if (!session || session.propertyId !== propertyId) throw new ApiError('not_found', 'Upload session not found.');
    if (session.status === 'ABORTED') {
      return context.json({ success: true, alreadyAborted: true, uploadSessionId: session.id }, 200);
    }
    if (session.status === 'UPLOADING') {
      if (!(await input.store.transition({
        sessionId: session.id, ownerId: user.id, from: ['UPLOADING'], to: 'ABORTING',
        now: (input.now ?? (() => new Date()))().toISOString(),
      }))) conflict('Upload session is already changing state.');
    } else if (session.status === 'FAILED') {
      if (session.recoveryAction !== 'ABORT') conflict('This failed session is not eligible for abort retry.');
      if (!(await input.store.transition({
        sessionId: session.id, ownerId: user.id, from: ['FAILED'], to: 'ABORTING',
        now: (input.now ?? (() => new Date()))().toISOString(),
      }))) conflict('Upload session is already changing state.');
    } else if (session.status !== 'ABORTING') {
      conflict('Upload session cannot be aborted in its current state.');
    }

    const now = (input.now ?? (() => new Date()))();
    const workerId = (input.createWorkerId ?? (() => crypto.randomUUID()))();
    const claimed = await input.store.claimDue({
      workerId, now: now.toISOString(),
      leaseExpiresAt: new Date(now.getTime() + (input.leaseMs ?? 2 * 60_000)).toISOString(),
      sessionId: session.id,
    });
    if (!claimed) conflict('Upload abort is already running or awaiting retry.');

    try {
      await input.bucket.resumeMultipartUpload(claimed.objectKey, claimed.r2UploadId).abort();
      const completed = await input.store.markAborted({
        sessionId: claimed.id, workerId,
        now: (input.now ?? (() => new Date()))().toISOString(),
      });
      if (!completed) throw new Error('D1_ABORT_COMMIT_REJECTED');
      return context.json({ success: true, uploadSessionId: claimed.id, status: 'ABORTED' }, 200);
    } catch {
      const retryNow = (input.now ?? (() => new Date()))();
      await input.store.scheduleRetry({
        sessionId: claimed.id, workerId, now: retryNow.toISOString(),
        nextAttemptAt: new Date(retryNow.getTime() + (input.retryDelayMs ?? 5 * 60_000)).toISOString(),
        errorCode: 'R2_ABORT_OR_D1_COMMIT_FAILED',
      }).catch(() => false);
      throw new ApiError('internal_error', 'Upload abort could not be confirmed yet. The session is retained for safe recovery.');
    }
  };
}
