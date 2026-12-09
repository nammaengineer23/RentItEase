import { enqueueOwnerReelRenderJob, type ReelRenderJobStore, type ReelRenderJobRecord } from './render-job-queue';

export async function runReelRenderJobQueueSyntheticTests(): Promise<Record<string, boolean>> {
  const owner = { id: 'owner-1', role: 'OWNER' };
  const rows = new Map<string, ReelRenderJobRecord>();
  const store: ReelRenderJobStore = {
    async enqueue(input) {
      if (rows.has(input.idempotencyKey)) return null;
      const row: ReelRenderJobRecord = { ...input, status: 'PENDING', createdAt: input.now };
      rows.set(input.idempotencyKey, row);
      return row;
    },
    async findByIdempotencyKey(key, ownerId) {
      const row = rows.get(key);
      return row?.ownerId === ownerId ? row : null;
    },
  };
  const checks: Record<string, boolean> = {};
  const grant = await enqueueOwnerReelRenderJob(owner,{propertyId:'property-1',sourceVideoAssetId:'video-1',idempotencyKey:'request-0001'},store,new Date('2026-12-09T00:00:00.000Z'));
  checks.ownerCanQueueWithCurrentConsentVersion = grant.status === 202 && (grant.body.job as ReelRenderJobRecord).consentVersion === '1.0';
  checks.jobStartsPendingAndBoundToOwner = (grant.body.job as ReelRenderJobRecord).status === 'PENDING' && (grant.body.job as ReelRenderJobRecord).ownerId === owner.id;
  const duplicate = await enqueueOwnerReelRenderJob(owner,{propertyId:'property-1',sourceVideoAssetId:'video-1',idempotencyKey:'request-0001'},store);
  checks.idempotencyReturnsExistingJob = duplicate.status === 200 && duplicate.body.deduplicated === true && rows.size === 1;
  const wrongOwner = await enqueueOwnerReelRenderJob({id:'user-2',role:'USER'},{propertyId:'property-1',sourceVideoAssetId:'video-1'},store);
  checks.nonOwnerDenied = wrongOwner.status === 403;
  const unknownField = await enqueueOwnerReelRenderJob(owner,{propertyId:'property-1',sourceVideoAssetId:'video-1',objectKey:'attacker-key'},store);
  checks.clientCannotSupplyRendererOrStorageFields = unknownField.status === 400;
  const invalidKey = await enqueueOwnerReelRenderJob(owner,{propertyId:'property-1',sourceVideoAssetId:'video-1',idempotencyKey:'x'},store);
  checks.shortIdempotencyKeyRejected = invalidKey.status === 400;
  const noConsentStore: ReelRenderJobStore = { ...store, async enqueue() { return null; } };
  const noConsent = await enqueueOwnerReelRenderJob(owner,{propertyId:'property-1',sourceVideoAssetId:'video-1'},noConsentStore);
  checks.missingActiveConsentOrSourceVideoRejected = noConsent.status === 409;
  if (Object.values(checks).some(value => value !== true)) throw new Error('Reel render queue synthetic test failed');
  return checks;
}
