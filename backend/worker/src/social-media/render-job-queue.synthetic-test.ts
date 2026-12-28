import { completeLeasedReelRenderJob, failLeasedReelRenderJob, claimNextEligibleReelRenderJob, enqueueOwnerReelRenderJob, type ReelRenderJobStore, type ReelRenderJobRecord } from './render-job-queue';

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


export async function runReelRenderJobClaimSyntheticTests(): Promise<Record<string, boolean>> {
  const calls: Array<{leaseToken:string;now:string;leaseExpiresAt:string}> = [];
  const store = {
    async claimNext(input: {leaseToken:string;now:string;leaseExpiresAt:string}) {
      calls.push(input);
      return {
        id:'job-1',propertyId:'property-1',ownerId:'owner-1',sourceVideoAssetId:'video-1',
        consentVersion:'1.0',attempts:1,maxAttempts:3,leaseToken:input.leaseToken,
        leaseExpiresAt:input.leaseExpiresAt,
      };
    },
  };
  const now = new Date('2026-12-09T12:00:00.000Z');
  const result = await claimNextEligibleReelRenderJob(store,now);
  const job = result.body.job as {id:string;attempts:number;maxAttempts:number;leaseExpiresAt:string;leaseToken:string};
  const checks: Record<string,boolean> = {
    claimReturnsOnlyStoreApprovedJob: result.status === 200 && job.id === 'job-1',
    leaseIsExactlyTenMinutes: job.leaseExpiresAt === '2026-12-09T12:10:00.000Z',
    leaseTokenIsOpaqueAndGenerated: typeof job.leaseToken === 'string' && job.leaseToken.length >= 32,
    attemptLimitRemainsThree: job.attempts === 1 && job.maxAttempts === 3,
    storeReceivesSingleAtomicClaimRequest: calls.length === 1,
  };
  const empty = await claimNextEligibleReelRenderJob({async claimNext(){return null;}},now);
  checks.emptyQueueDoesNotInventJob = empty.status === 204 && empty.body.status === 'empty';
  if (Object.values(checks).some(value=>value!==true)) throw new Error('Render job claim synthetic test failed');
  return checks;
}


export async function runReelRenderJobCompletionSyntheticTests(): Promise<Record<string,boolean>> {
  let completedInput:Record<string,unknown>|null=null;
  let failedInput:Record<string,unknown>|null=null;
  const store={
    async complete(input:Record<string,unknown>){completedInput=input;return true;},
    async fail(input:Record<string,unknown>){failedInput=input;return 'RETRY' as const;},
  };
  const now=new Date('2026-12-09T12:00:00.000Z');
  const leaseToken='12345678-1234-4123-8123-123456789012';
  const valid=await completeLeasedReelRenderJob(store,{
    jobId:'job-1',leaseToken,objectKey:'properties/property-1/generated-reels/output.mp4',
    contentType:'video/mp4',byteSize:1024,
  },now);
  const invalidKey=await completeLeasedReelRenderJob(store,{
    jobId:'job-1',leaseToken,objectKey:'../../private/object.mp4',
    contentType:'video/mp4',byteSize:1024,
  },now);
  const failed=await failLeasedReelRenderJob(store,{jobId:'job-1',leaseToken,errorCode:'RENDER_FAILED'},now);
  const invalidCode=await failLeasedReelRenderJob(store,{jobId:'job-1',leaseToken,errorCode:'secret-access-token'},now);
  const checks={
    validOutputDelegatesToAtomicStore:valid.status===200 && completedInput!==null,
    unsafeObjectKeyRejected:invalidKey.status===400,
    safeFailureCodeAccepted:failed.status===200 && failedInput?.errorCode==='RENDER_FAILED',
    secretOrUnrecognizedFailureCodeRejected:invalidCode.status===400,
    generatedOutputIdIsNotClientControlled:typeof completedInput?.reelId==='string',
  };
  if(Object.values(checks).some(v=>v!==true))throw new Error('Render completion synthetic test failed');
  return checks;
}
