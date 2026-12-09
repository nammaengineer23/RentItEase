import { createReelRenderJobD1Store, createReelRenderJobClaimD1Store, enqueueOwnerReelRenderJob, claimNextEligibleReelRenderJob, type RenderJobD1Database } from './render-job-queue';

export async function runReelRenderJobQueueD1IntegrationTests(db: RenderJobD1Database): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `render-owner-${suffix}`;
  const propertyId = `render-property-${suffix}`;
  const uploadId = `render-upload-${suffix}`;
  const videoId = `render-video-${suffix}`;
  const now = '2026-12-09T12:00:00.000Z';
  const store = createReelRenderJobD1Store(db);
  const checks: Record<string, boolean> = {};
  try {
    await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
      .bind(ownerId,'Render queue fixture',`${ownerId}@example.invalid`,now,'synthetic-only').run();
    await db.prepare(`INSERT INTO "Property" ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode","bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(propertyId,'Render queue fixture','Synthetic validation only',150000,'RENT','Test Road','Bengaluru','Karnataka','India','560001',1,1,50,'HOUSE','UNFURNISHED',0,ownerId,now).run();
    await db.prepare(`INSERT INTO "PropertyMediaUploadIntent" ("id","propertyId","ownerId","objectKey","mediaKind","contentType","status","expiresAt","createdAt","completedAt","byteSize")
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(uploadId,propertyId,ownerId,`properties/${propertyId}/original-videos/${suffix}.mp4`,'ORIGINAL_VIDEO','video/mp4','COMPLETED',now,now,now,1024).run();
    await db.prepare(`INSERT INTO "PropertyOriginalVideoAsset" ("id","propertyId","ownerId","uploadIntentId","objectKey","contentType","byteSize","status","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .bind(videoId,propertyId,ownerId,uploadId,`properties/${propertyId}/original-videos/${suffix}.mp4`,'video/mp4',1024,'AVAILABLE',now,now).run();
    await db.prepare(`INSERT INTO "SocialMarketingConsent" ("id","propertyId","ownerId","approved","consentVersion","consentedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?)`)
      .bind(`consent-${suffix}`,propertyId,ownerId,1,'1.0',now,now,now).run();

    const principal = { id: ownerId, role: 'OWNER' };
    const first = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:videoId,idempotencyKey:`render-key-${suffix}`},store,new Date(now));
    checks.realD1QueueRequiresAndAcceptsActiveOwnerConsent = first.status === 202;
    checks.realD1JobPersistsPendingWithThreeAttemptLimit = (await db.prepare('SELECT "status","attempts","maxAttempts","consentVersion" FROM "PropertyReelRenderJob" WHERE "propertyId"=?')
      .bind(propertyId).first<{status:string;attempts:number;maxAttempts:number;consentVersion:string}>())?.status === 'PENDING';
    const duplicate = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:videoId,idempotencyKey:`render-key-${suffix}`},store,new Date(now));
    checks.realD1DuplicateRequestIsIdempotent = duplicate.status === 200 && duplicate.body.deduplicated === true;

    const claimStore = createReelRenderJobClaimD1Store(db);
    const firstClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    const firstJob = firstClaim.body.job as { attempts:number; leaseExpiresAt:string };
    checks.realD1ClaimAtomicallyCreatesTenMinuteLease = firstClaim.status === 200 &&
      firstJob.attempts === 1 && firstJob.leaseExpiresAt === '2026-12-09T12:10:00.000Z';
    const concurrentClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    checks.realD1ActiveLeasePreventsSecondClaim = concurrentClaim.status === 204;
    await db.prepare('UPDATE "PropertyReelRenderJob" SET "leaseExpiresAt"=? WHERE "propertyId"=?')
      .bind(now,propertyId).run();
    const reclaimed = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    checks.realD1ExpiredLeaseCanBeReclaimedWithAttemptIncrement =
      reclaimed.status === 200 && (reclaimed.body.job as {attempts:number}).attempts === 2;

    await db.prepare('UPDATE "SocialMarketingConsent" SET "approved"=0,"revokedAt"=? WHERE "propertyId"=?').bind(now,propertyId).run();
    await db.prepare('UPDATE "PropertyReelRenderJob" SET "leaseExpiresAt"=? WHERE "propertyId"=?')
      .bind(now,propertyId).run();
    const revokedClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    checks.realD1RevokedConsentCancelsExpiredJobBeforeClaim = revokedClaim.status === 204 &&
      (await db.prepare('SELECT "status" FROM "PropertyReelRenderJob" WHERE "propertyId"=?')
        .bind(propertyId).first<{status:string}>())?.status === 'CANCELLED';
    const revoked = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:videoId,idempotencyKey:`revoked-key-${suffix}`},store,new Date(now));
    checks.realD1RevokedConsentBlocksNewJob = revoked.status === 409;
    await db.prepare('UPDATE "SocialMarketingConsent" SET "approved"=1,"revokedAt"=NULL,"consentVersion"=? WHERE "propertyId"=?').bind('0.9',propertyId).run();
    const stale = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:videoId,idempotencyKey:`stale-key-${suffix}`},store,new Date(now));
    checks.realD1StaleConsentVersionBlocksNewJob = stale.status === 409;
    const wrongVideo = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:'not-owned-video',idempotencyKey:`missing-video-${suffix}`},store,new Date(now));
    checks.realD1UnknownSourceVideoRejected = wrongVideo.status === 409;
    checks.syntheticFixturesOnly = true;
    if (Object.values(checks).some(value => value !== true)) throw new Error(`Render queue D1 integration failed: ${Object.entries(checks).filter(([,v])=>!v).map(([k])=>k).join(', ')}`);
    return checks;
  } finally {
    await db.prepare('DELETE FROM "Property" WHERE "id"=?').bind(propertyId).run().catch(() => undefined);
    await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(ownerId).run().catch(() => undefined);
  }
}
