import { verifyTrustedRendererCallback } from './renderer-callback-auth';
import { claimNextEligibleReelRenderJob, failLeasedReelRenderJob, type ReelRenderJobClaimStore, type ReelRenderJobCompletionStore } from './render-job-queue';

export interface RendererSourceAsset {
  objectKey: string;
  contentType: string;
  byteSize: number;
}
export interface RendererJobClaimStore extends ReelRenderJobClaimStore, ReelRenderJobCompletionStore {
  findAvailableSource(assetId: string, propertyId: string, ownerId: string): Promise<RendererSourceAsset | null>;
}
export interface RendererJobClaimResponse {
  status: number;
  body: Record<string, unknown>;
}
export async function handleTrustedRendererJobClaim(
  request: Request,
  secret: string | undefined,
  store: RendererJobClaimStore,
  signSourceUrl: (objectKey: string, now: Date) => Promise<string>,
  signOutputUploadUrl: (objectKey: string, contentType: string, now: Date) => Promise<{ url: string; headers: { 'Content-Type': string } }>,
  now = new Date(),
): Promise<RendererJobClaimResponse> {
  if (request.method.toUpperCase() !== 'POST') return { status: 405, body: { status: 'method_not_allowed' } };
  const contentType = (request.headers.get('Content-Type') ?? '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') return { status: 415, body: { status: 'unsupported_media_type' } };
  const auth = await verifyTrustedRendererCallback(request, secret, now);
  if (!auth.ok) return { status: auth.reason === 'missing_secret' ? 503 : 401, body: { status: 'unauthorized', reason: auth.reason } };
  let body: unknown;
  try { body = await request.json(); } catch { return { status: 400, body: { status: 'invalid_json' } }; }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 0) {
    return { status: 400, body: { status: 'invalid_claim_request' } };
  }
  const claim = await claimNextEligibleReelRenderJob(store, now);
  if (claim.status !== 200) return claim;
  const job = claim.body.job as {
    id: string; propertyId: string; ownerId: string; sourceVideoAssetId: string;
    attempts: number; maxAttempts: number; leaseToken: string; leaseExpiresAt: string;
  };
  const source = await store.findAvailableSource(job.sourceVideoAssetId, job.propertyId, job.ownerId);
  if (!source || !source.objectKey.startsWith(`properties/${job.propertyId}/original-videos/`) ||
      !['video/mp4', 'video/quicktime', 'video/x-m4v'].includes(source.contentType) ||
      !Number.isSafeInteger(source.byteSize) || source.byteSize < 1 || source.byteSize > 500 * 1024 * 1024) {
    await failLeasedReelRenderJob(store, { jobId: job.id, leaseToken: job.leaseToken, errorCode: 'SOURCE_UNAVAILABLE' }, now);
    return { status: 409, body: { status: 'source_unavailable' } };
  }
  try {
    const outputObjectKey = `properties/${job.propertyId}/generated-reels/${job.id}-${job.attempts}.mp4`;
    const [sourceVideoUrl, outputUpload] = await Promise.all([
      signSourceUrl(source.objectKey, now),
      signOutputUploadUrl(outputObjectKey, 'video/mp4', now),
    ]);
    return {
      status: 200,
      body: {
        status: 'claimed',
        job: {
          id: job.id, propertyId: job.propertyId, attempts: job.attempts,
          maxAttempts: job.maxAttempts, leaseToken: job.leaseToken, leaseExpiresAt: job.leaseExpiresAt,
          sourceVideo: { url: sourceVideoUrl, contentType: source.contentType, byteSize: source.byteSize, expiresInSeconds: 300 },
          outputUpload: { url: outputUpload.url, headers: outputUpload.headers, expiresInSeconds: 300 },
          outputObjectKey,
        },
      },
    };
  } catch {
    await failLeasedReelRenderJob(store, { jobId: job.id, leaseToken: job.leaseToken, errorCode: 'RENDERER_UNAVAILABLE' }, now);
    return { status: 503, body: { status: 'source_signing_unavailable' } };
  }
}
