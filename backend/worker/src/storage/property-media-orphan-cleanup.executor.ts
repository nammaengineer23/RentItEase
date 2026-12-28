import {
  createPropertyMediaOrphanCleanupD1Repository,
  type PropertyMediaOrphanCleanupDatabase,
  type PropertyMediaOrphanCleanupJob,
} from './property-media-orphan-cleanup.d1-repository';

export interface PropertyMediaOrphanCleanupBucket {
  /** Cloudflare R2 delete is idempotent: deleting a missing key succeeds. */
  delete(key: string): Promise<void>;
}

export type PropertyMediaOrphanCleanupExecutorResult =
  | { status: 'completed'; uploadIntentId: string }
  | { status: 'retry_scheduled'; uploadIntentId: string; errorCode: string }
  | { status: 'lease_lost'; uploadIntentId: string }
  | { status: 'no_job' };

/**
 * Processes at most one leased cleanup job. No public route calls this function.
 * The caller is responsible for scheduling it only after staging acceptance.
 */
export async function runOnePropertyMediaOrphanCleanup(input: {
  db: PropertyMediaOrphanCleanupDatabase;
  bucket: PropertyMediaOrphanCleanupBucket;
  workerId: string;
  uploadIntentId?: string;
  now: Date;
  leaseDurationMs?: number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
  /** Test seam for deterministic failure injection. */
  beforeDelete?: (job: PropertyMediaOrphanCleanupJob) => Promise<void>;
  clock?: () => Date;
}): Promise<PropertyMediaOrphanCleanupExecutorResult> {
  const now = input.now;
  const leaseDurationMs = input.leaseDurationMs ?? 60_000;
  const retryBaseDelayMs = input.retryBaseDelayMs ?? 60_000;
  const retryMaxDelayMs = input.retryMaxDelayMs ?? 60 * 60_000;
  if (!Number.isFinite(now.getTime()) || !Number.isInteger(leaseDurationMs) ||
      leaseDurationMs < 5_000 || leaseDurationMs > 5 * 60_000 ||
      !Number.isInteger(retryBaseDelayMs) || retryBaseDelayMs < 1_000 ||
      !Number.isInteger(retryMaxDelayMs) || retryMaxDelayMs < retryBaseDelayMs) {
    throw new Error('Invalid property-media cleanup executor configuration');
  }

  const clock = input.clock ?? (() => new Date());
  const repo = createPropertyMediaOrphanCleanupD1Repository(input.db);
  const nowIso = now.toISOString();
  const leaseExpiresAt = new Date(now.getTime() + leaseDurationMs).toISOString();
  const job = await repo.claimNext({ workerId: input.workerId, now: nowIso, leaseExpiresAt, uploadIntentId: input.uploadIntentId });
  if (!job) return { status: 'no_job' };

  // Revalidate exact identity, canonical key, reference absence and live lease
  // immediately before touching R2. A false result always fails closed.
  const validationNow = clock();
  if (!Number.isFinite(validationNow.getTime())) throw new Error('Invalid cleanup executor clock');
  if (!(await repo.isStillUnreferenced({ job, now: validationNow.toISOString() }))) {
    const retryNow = clock();
    const retryAt = new Date(retryNow.getTime() + retryBaseDelayMs).toISOString();
    const recorded = await repo.scheduleRetry({
      jobId: job.id, workerId: job.leaseOwner, leaseExpiresAt: job.leaseExpiresAt,
      now: retryNow.toISOString(), availableAt: retryAt, errorCode: 'REFERENCE_REVALIDATION_FAILED',
    });
    return recorded
      ? { status: 'retry_scheduled', uploadIntentId: job.uploadIntentId, errorCode: 'REFERENCE_REVALIDATION_FAILED' }
      : { status: 'lease_lost', uploadIntentId: job.uploadIntentId };
  }

  try {
    await input.beforeDelete?.(job);
    // The pre-delete hook may yield long enough for the lease to expire or be reclaimed.
    // Revalidate again at the last possible point before the irreversible R2 call.
    const deleteNow = clock();
    if (!Number.isFinite(deleteNow.getTime()) || !(await repo.isStillUnreferenced({ job, now: deleteNow.toISOString() }))) {
      return { status: 'lease_lost', uploadIntentId: job.uploadIntentId };
    }
    // Cloudflare R2 Bucket.delete is idempotent, including when the object is
    // already absent. The key comes only from the validated D1 job.
    await input.bucket.delete(job.objectKey);
  } catch {
    const retryNow = clock();
    const exponent = Math.min(20, Math.max(0, job.attempts - 1));
    const delay = Math.min(retryMaxDelayMs, retryBaseDelayMs * (2 ** exponent));
    const retryAt = new Date(retryNow.getTime() + delay).toISOString();
    const recorded = await repo.scheduleRetry({
      jobId: job.id, workerId: job.leaseOwner, leaseExpiresAt: job.leaseExpiresAt,
      now: retryNow.toISOString(), availableAt: retryAt, errorCode: 'R2_DELETE_UNAVAILABLE',
    });
    return recorded
      ? { status: 'retry_scheduled', uploadIntentId: job.uploadIntentId, errorCode: 'R2_DELETE_UNAVAILABLE' }
      : { status: 'lease_lost', uploadIntentId: job.uploadIntentId };
  }

  // If the lease expired during DELETE or D1 confirmation fails, leave the
  // job recoverable. A later retry safely repeats the idempotent R2 delete.
  const completed = await repo.markCompleted({
    jobId: job.id, workerId: job.leaseOwner, leaseExpiresAt: job.leaseExpiresAt,
    now: clock().toISOString(),
  });
  return completed
    ? { status: 'completed', uploadIntentId: job.uploadIntentId }
    : { status: 'lease_lost', uploadIntentId: job.uploadIntentId };
}
