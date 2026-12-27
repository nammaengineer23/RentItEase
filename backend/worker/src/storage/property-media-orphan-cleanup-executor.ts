import {
  createR2PresignedDeleteUrl,
  type R2PresignConfig,
} from './r2-presigner';
import type {
  PropertyMediaOrphanCleanupJob,
} from './property-media-orphan-cleanup.d1-repository';

type CleanupRepository = {
  isStillUnreferenced(input: { job: PropertyMediaOrphanCleanupJob; now: string }): Promise<boolean>;
  markCompleted(input: {
    jobId: string; workerId: string; leaseExpiresAt: string; now: string;
  }): Promise<boolean>;
  scheduleRetry(input: {
    jobId: string; workerId: string; leaseExpiresAt: string; now: string;
    availableAt: string; errorCode: string;
  }): Promise<boolean>;
};
type DeleteResponse = { status: number };
type DeleteFetcher = (url: string, init: { method: 'DELETE' }) => Promise<DeleteResponse>;

export type PropertyMediaOrphanCleanupResult =
  | { status: 'completed'; objectWasAlreadyAbsent: boolean }
  | { status: 'skipped'; reason: 'lease_or_reference_check_failed' }
  | { status: 'retry_scheduled'; errorCode: string; retryPersisted: boolean }
  | { status: 'lease_lost' };

/**
 * Executes one already-claimed cleanup job. The caller owns scheduling and
 * claiming; this function never scans D1 or activates itself on a cron.
 */
export async function executeClaimedPropertyMediaOrphanCleanup(input: {
  job: PropertyMediaOrphanCleanupJob;
  workerId: string;
  repository: CleanupRepository;
  config: R2PresignConfig;
  now?: () => Date;
  fetcher?: DeleteFetcher;
}): Promise<PropertyMediaOrphanCleanupResult> {
  const now = input.now ?? (() => new Date());
  const clock = now();
  const nowIso = clock.toISOString();
  const job = input.job;
  if (
    job.status !== 'CLAIMED' ||
    job.leaseOwner !== input.workerId ||
    !Number.isFinite(Date.parse(job.leaseExpiresAt)) ||
    Date.parse(job.leaseExpiresAt) <= clock.getTime() ||
    !(await input.repository.isStillUnreferenced({ job, now: nowIso }))
  ) {
    return { status: 'skipped', reason: 'lease_or_reference_check_failed' };
  }

  // The URL is object-specific and expires quickly. Revalidate the D1 lease
  // after signing and immediately before issuing the irreversible DELETE.
  const url = await createR2PresignedDeleteUrl(input.config, job.objectKey, {
    now: clock,
    expiresInSeconds: 60,
  });
  const stillSafe = await input.repository.isStillUnreferenced({ job, now: now().toISOString() });
  if (!stillSafe) return { status: 'skipped', reason: 'lease_or_reference_check_failed' };

  let response: DeleteResponse;
  try {
    response = await (input.fetcher ?? ((target, init) => fetch(target, init)))(url, { method: 'DELETE' });
  } catch {
    return scheduleRetry(input.repository, job, input.workerId, now, 'R2_DELETE_NETWORK_ERROR');
  }

  if ((response.status >= 200 && response.status < 300) || response.status === 404) {
    const completed = await input.repository.markCompleted({
      jobId: job.id,
      workerId: input.workerId,
      leaseExpiresAt: job.leaseExpiresAt,
      now: now().toISOString(),
    });
    if (!completed) return { status: 'lease_lost' };
    return { status: 'completed', objectWasAlreadyAbsent: response.status === 404 };
  }

  const errorCode = response.status === 429 || response.status >= 500
    ? 'R2_DELETE_TEMPORARY_FAILURE'
    : 'R2_DELETE_REJECTED';
  return scheduleRetry(input.repository, job, input.workerId, now, errorCode);
}

async function scheduleRetry(
  repository: CleanupRepository,
  job: PropertyMediaOrphanCleanupJob,
  workerId: string,
  now: () => Date,
  errorCode: string,
): Promise<PropertyMediaOrphanCleanupResult> {
  const current = now();
  const delayMs = Math.min(60 * 60_000, 30_000 * Math.pow(2, Math.min(7, Math.max(0, job.attempts - 1))));
  const retryPersisted = await repository.scheduleRetry({
    jobId: job.id,
    workerId,
    leaseExpiresAt: job.leaseExpiresAt,
    now: current.toISOString(),
    availableAt: new Date(current.getTime() + delayMs).toISOString(),
    errorCode,
  });
  return { status: 'retry_scheduled', errorCode, retryPersisted };
}
