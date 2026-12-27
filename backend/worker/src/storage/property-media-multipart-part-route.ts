import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { streamPropertyMediaMultipartPart, type PropertyMediaR2Bucket } from './property-media-multipart-r2';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type PartReceipt = { partNumber: number; etag: string; byteSize: number };
export interface MultipartPartStore {
  findOwned(sessionId: string, ownerId: string): Promise<PropertyMediaMultipartSession | null>;
  claimPart(input: { sessionId: string; ownerId: string; partNumber: number; claimOwner: string; now: string; leaseExpiresAt: string }): Promise<boolean>;
  recordPart(input: { sessionId: string; ownerId: string; claimOwner: string; partNumber: number; etag: string; byteSize: number; now: string }): Promise<boolean>;
  releasePartClaim(input: { sessionId: string; partNumber: number; claimOwner: string }): Promise<boolean>;
}
function bad(message: string): never { throw new ApiError('bad_request', message); }

export function createPropertyMediaMultipartPartHandler(input: {
  store: MultipartPartStore;
  bucket: PropertyMediaR2Bucket;
  now?: () => Date;
  createClaimId?: () => string;
}) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (user.role !== 'USER' && user.role !== 'OWNER' && user.role !== 'ADMIN') {
      throw new ApiError('forbidden', 'This account cannot upload property media.');
    }
    const sessionId = context.req.param('sessionId');
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(sessionId)) throw new ApiError('not_found', 'Upload session not found.');
    const session = await input.store.findOwned(sessionId, user.id);
    if (!session) throw new ApiError('not_found', 'Upload session not found.');
    const propertyId = context.req.param('id');
    if (propertyId && propertyId !== session.propertyId) {
      throw new ApiError('not_found', 'Upload session not found.');
    }
    const now = (input.now ?? (() => new Date()))();
    if (session.status !== 'UPLOADING' || Date.parse(session.expiresAt) <= now.getTime()) {
      throw new ApiError('conflict', 'Upload session is no longer accepting parts.');
    }
    const rawPart = context.req.query('partNumber');
    if (!rawPart || !/^[1-9][0-9]{0,4}$/.test(rawPart)) bad('A valid partNumber query parameter is required.');
    const partNumber = Number(rawPart);
    if (partNumber > session.expectedPartCount) bad('Part number is outside the server upload plan.');
    const expectedLength = partNumber < session.expectedPartCount
      ? session.partSize
      : session.expectedBytes - session.partSize * (session.expectedPartCount - 1);
    const contentLength = Number(context.req.header('content-length'));
    if (!Number.isSafeInteger(contentLength) || contentLength !== expectedLength) {
      bad('Content-Length does not match the expected part size.');
    }
    if (!context.req.raw.body) bad('A request body is required.');
    const claimOwner = (input.createClaimId ?? (() => crypto.randomUUID()))();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(claimOwner)) throw new Error('Multipart claim ID generator returned an unsafe value.');
    const leaseExpiresAt = new Date(now.getTime() + 2 * 60 * 1000).toISOString();
    const claimed = await input.store.claimPart({
      sessionId, ownerId: user.id, partNumber, claimOwner,
      now: now.toISOString(), leaseExpiresAt,
    });
    if (!claimed) throw new ApiError('conflict', 'This part is already uploaded or currently being uploaded.');
    try {
      const uploaded = await streamPropertyMediaMultipartPart({
        bucket: input.bucket, key: session.objectKey, uploadId: session.r2UploadId,
        partNumber, contentLength, expectedLength, body: context.req.raw.body,
      });
      const recorded = await input.store.recordPart({
        sessionId, ownerId: user.id, claimOwner, partNumber,
        etag: uploaded.etag, byteSize: expectedLength, now: (input.now ?? (() => new Date()))().toISOString(),
      });
      if (!recorded) throw new ApiError('conflict', 'Part receipt could not be committed; retry after the claim expires.');
      return context.json({ success: true, partNumber, byteSize: expectedLength }, 200);
    } catch (error) {
      await input.store.releasePartClaim({ sessionId, partNumber, claimOwner }).catch(() => false);
      throw error;
    }
  };
}
