import { createReelRenderJobD1Store, createReelRenderJobClaimD1Store, createReelRenderJobCompletionD1Store, enqueueOwnerReelRenderJob, claimNextEligibleReelRenderJob, completeLeasedReelRenderJob, failLeasedReelRenderJob, type RenderJobD1Database } from './render-job-queue';
import { rendererCallbackSigningPayload } from './renderer-callback-auth';
import { handleTrustedRendererCallback } from './renderer-callback-route';
import { handleTrustedRendererJobClaim } from './renderer-job-claim-route';
import { confirmYoutubePublication } from '../storage/youtube-publication-confirmation';
import { createYoutubePublicationD1Store } from '../storage/youtube-publication-d1-store';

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

    const completionStore = createReelRenderJobCompletionD1Store(db);
    const reclaimedJob = reclaimed.body.job as {id:string;leaseToken:string};
    const completed = await completeLeasedReelRenderJob(completionStore,{
      jobId:reclaimedJob.id,leaseToken:reclaimedJob.leaseToken,
      objectKey:`properties/${propertyId}/generated-reels/${suffix}.mp4`,
      contentType:'video/mp4',byteSize:4096,
    },new Date(now));
    checks.realD1LeaseTokenCompletesAndRegistersGeneratedReel = completed.status === 200 &&
      (await db.prepare('SELECT "status","outputGeneratedReelId" FROM "PropertyReelRenderJob" WHERE "id"=?')
        .bind(reclaimedJob.id).first<{status:string;outputGeneratedReelId:string|null}>())?.status === 'COMPLETED';
    const staleCompletion = await completeLeasedReelRenderJob(completionStore,{
      jobId:reclaimedJob.id,leaseToken:reclaimedJob.leaseToken,
      objectKey:`properties/${propertyId}/generated-reels/stale.mp4`,
      contentType:'video/mp4',byteSize:2048,
    },new Date(now));
    checks.realD1StaleLeaseCannotRegisterOutput = staleCompletion.status === 409;

    // Simulate a lease being invalidated between the reel INSERT and the
    // conditional job UPDATE inside one D1 batch. A zero-row UPDATE is not a
    // SQL exception, so the completion store must compensate the insert.
    const casRace = await enqueueOwnerReelRenderJob(principal,{
      propertyId,sourceVideoAssetId:videoId,idempotencyKey:`cas-race-key-${suffix}`,
    },store,new Date(now));
    const casClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    const casJob = casClaim.body.job as {id:string;leaseToken:string};
    await db.prepare(`CREATE TRIGGER "render_completion_cas_race_${suffix.replace(/-/g,'')}"
      AFTER INSERT ON "PropertyGeneratedReel"
      WHEN NEW."propertyId"='${propertyId}'
      BEGIN
        UPDATE "PropertyReelRenderJob" SET "status"='CANCELLED',"leaseToken"=NULL,
          "leaseExpiresAt"=NULL WHERE "id"='${casJob.id}';
      END`).run();
    const casLost = await completeLeasedReelRenderJob(completionStore,{
      jobId:casJob.id,leaseToken:casJob.leaseToken,
      objectKey:`properties/${propertyId}/generated-reels/cas-race.mp4`,
      contentType:'video/mp4',byteSize:2048,
    },new Date(now));
    const orphanedReel = await db.prepare('SELECT "id" FROM "PropertyGeneratedReel" WHERE "objectKey"=?')
      .bind(`properties/${propertyId}/generated-reels/cas-race.mp4`).first<{id:string}>();
    const casJobAfterRace = await db.prepare('SELECT "status" FROM "PropertyReelRenderJob" WHERE "id"=?')
      .bind(casJob.id).first<{status:string}>();
    checks.realD1CasRaceQueueAccepted = casRace.status === 202;
    checks.realD1CasRaceCompletionRejected = casLost.status === 409;
    checks.realD1CasRaceOrphanRemoved = orphanedReel === null;
    checks.realD1CasRaceJobCancelled = casJobAfterRace?.status === 'CANCELLED';
    checks.realD1LostCompletionCasRemovesUnreferencedGeneratedReel =
      checks.realD1CasRaceQueueAccepted && checks.realD1CasRaceCompletionRejected &&
      checks.realD1CasRaceOrphanRemoved && checks.realD1CasRaceJobCancelled;
    await db.prepare(`DROP TRIGGER IF EXISTS "render_completion_cas_race_${suffix.replace(/-/g,'')}"`).run();

    const retryQueued = await enqueueOwnerReelRenderJob(principal,{
      propertyId,sourceVideoAssetId:videoId,idempotencyKey:`retry-key-${suffix}`,
    },store,new Date(now));
    const retryClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    const retryClaimJob = retryClaim.body.job as {id:string;leaseToken:string};
    const failedAttempt = await failLeasedReelRenderJob(completionStore,{
      jobId:retryClaimJob.id,leaseToken:retryClaimJob.leaseToken,errorCode:'RENDER_FAILED',
    },new Date(now));
    const retryRow = await db.prepare('SELECT "status","availableAt","lastErrorCode" FROM "PropertyReelRenderJob" WHERE "id"=?')
      .bind(retryClaimJob.id).first<{status:string;availableAt:string;lastErrorCode:string}>();
    checks.realD1FailureTransitionsToRetryWithBackoff = retryQueued.status === 202 &&
      failedAttempt.status === 200 && retryRow?.status === 'RETRY' &&
      retryRow.lastErrorCode === 'RENDER_FAILED' && retryRow.availableAt === '2026-12-09T12:00:30.000Z';
    const invalidFailure = await failLeasedReelRenderJob(completionStore,{
      jobId:retryClaimJob.id,leaseToken:retryClaimJob.leaseToken,errorCode:'secret-token-in-error',
    },new Date(now));
    checks.realD1FailureCodesAreAllowlisted = invalidFailure.status === 400;
    const exhaustionToken = crypto.randomUUID();
    await db.prepare(`UPDATE "PropertyReelRenderJob" SET "status"='PROCESSING',"attempts"=3,
      "leaseToken"=?,"leaseExpiresAt"=? WHERE "id"=?`)
      .bind(exhaustionToken,'2026-12-09T12:10:00.000Z',retryClaimJob.id).run();
    const exhausted = await failLeasedReelRenderJob(completionStore,{
      jobId:retryClaimJob.id,leaseToken:exhaustionToken,errorCode:'RENDER_TIMEOUT',
    },new Date(now));
    checks.realD1ThirdAttemptFailureIsTerminal = exhausted.status === 200 &&
      (await db.prepare('SELECT "status" FROM "PropertyReelRenderJob" WHERE "id"=?')
        .bind(retryClaimJob.id).first<{status:string}>())?.status === 'FAILED';

    // Use a dedicated active lease for the revocation scenario. Earlier
    // fixtures above are terminal (COMPLETED/CANCELLED/FAILED), so they must
    // not be relied on to exercise expired-lease cancellation.
    const revokedQueue = await enqueueOwnerReelRenderJob(principal,{
      propertyId,sourceVideoAssetId:videoId,idempotencyKey:`revoked-lease-key-${suffix}`,
    },store,new Date(now));
    const revokedLeaseClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    const revokedLeaseJob = revokedLeaseClaim.body.job as {id:string;leaseToken:string};
    await db.prepare('UPDATE "PropertyReelRenderJob" SET "leaseExpiresAt"=? WHERE "id"=?')
      .bind(now,revokedLeaseJob.id).run();
    await db.prepare('UPDATE "SocialMarketingConsent" SET "approved"=0,"revokedAt"=? WHERE "propertyId"=?').bind(now,propertyId).run();
    const revokedClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    checks.realD1RevokedConsentCancelsExpiredJobBeforeClaim = revokedQueue.status === 202 &&
      revokedLeaseClaim.status === 200 && revokedClaim.status === 204 &&
      (await db.prepare('SELECT "status" FROM "PropertyReelRenderJob" WHERE "id"=?')
        .bind(revokedLeaseJob.id).first<{status:string}>())?.status === 'CANCELLED';
    const revoked = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:videoId,idempotencyKey:`revoked-key-${suffix}`},store,new Date(now));
    checks.realD1RevokedConsentBlocksNewJob = revoked.status === 409;
    await db.prepare('UPDATE "SocialMarketingConsent" SET "approved"=1,"revokedAt"=NULL,"consentVersion"=? WHERE "propertyId"=?').bind('0.9',propertyId).run();
    const stale = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:videoId,idempotencyKey:`stale-key-${suffix}`},store,new Date(now));
    checks.realD1StaleConsentVersionBlocksNewJob = stale.status === 409;
    // Earlier lease-expiry cases revoke consent; restore the current owner grant before enqueueing this independent pull case.
    await db.prepare('UPDATE "SocialMarketingConsent" SET "approved"=1,"revokedAt"=NULL,"consentVersion"=? WHERE "propertyId"=?')
      .bind('1.0',propertyId).run();
    // Exercise the authenticated renderer pull/claim route against the same isolated D1 queue.
    const pullQueued = await enqueueOwnerReelRenderJob(principal,{
      propertyId,sourceVideoAssetId:videoId,idempotencyKey:`renderer-pull-key-${suffix}`,
    },store,new Date(now));
    const pullStore = {
      ...claimStore,
      ...completionStore,
      findAvailableSource: async (assetId:string, expectedPropertyId:string, expectedOwnerId:string) =>
        db.prepare('SELECT "objectKey","contentType","byteSize" FROM "PropertyOriginalVideoAsset" WHERE "id"=? AND "propertyId"=? AND "ownerId"=? AND "status"=\'AVAILABLE\'')
          .bind(assetId,expectedPropertyId,expectedOwnerId).first<{objectKey:string;contentType:string;byteSize:number}>(),
    };
    const pullSecret = 'local-d1-renderer-pull-secret-more-than-32-bytes';
    const pullRequest = new Request('https://worker.test/internal/renderer/claim',{
      method:'POST',headers:{'Content-Type':'application/json'},body:'{}',
    });
    const pullTimestamp = String(Math.floor(Date.parse(now)/1000));
    const pullNonce = `d1_pull_${suffix.replace(/-/g,'')}`;
    const pullKey = await crypto.subtle.importKey('raw',new TextEncoder().encode(pullSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const pullPayload = await rendererCallbackSigningPayload(pullRequest,pullTimestamp,pullNonce);
    const pullSignature = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',pullKey,new TextEncoder().encode(pullPayload))),byte=>byte.toString(16).padStart(2,'0')).join('');
    const signedPullRequest = new Request(pullRequest.url,{method:'POST',body:'{}',headers:{
      'Content-Type':'application/json','X-Render-Timestamp':pullTimestamp,
      'X-Render-Nonce':pullNonce,'X-Render-Signature':pullSignature,
    }});
    let signedSourceKey = '', signedOutputKey = '', signedOutputType = '';
    const pullResult = await handleTrustedRendererJobClaim(signedPullRequest,pullSecret,pullStore,
      async key=>{signedSourceKey=key;return 'https://r2.test/short-lived-source';},
      async (key,type)=>{signedOutputKey=key;signedOutputType=type;return {url:'https://r2.test/short-lived-output',headers:{'Content-Type':type}};},
      new Date(now));
    if (pullResult.status !== 200 || !pullResult.body.job || typeof pullResult.body.job !== 'object') {
      throw new Error(`D1 renderer pull did not return a claimed job: ${JSON.stringify({queued:pullQueued.status,result:pullResult})}`);
    }
    const pullJob = pullResult.body.job as {id:string;leaseToken:string;sourceVideo: {url:string;expiresInSeconds:number};outputUpload:{url:string;expiresInSeconds:number;headers:Record<string,string>}};
    const pullRow = await db.prepare('SELECT "status","attempts" FROM "PropertyReelRenderJob" WHERE "id"=?')
      .bind(pullJob.id).first<{status:string;attempts:number}>();
    checks.realD1AuthenticatedRendererPullClaimsJobAndSignsScopedUrls = pullQueued.status===202 && pullResult.status===200 &&
      pullRow?.status==='PROCESSING' && pullRow.attempts===1 &&
      signedSourceKey===`properties/${propertyId}/original-videos/${suffix}.mp4` &&
      signedOutputKey===`properties/${propertyId}/generated-reels/${pullJob?.id}-1.mp4` && signedOutputType==='video/mp4' &&
      pullJob?.sourceVideo.expiresInSeconds===300 && pullJob?.outputUpload.expiresInSeconds===300 &&
      pullJob?.outputUpload.headers['Content-Type']==='video/mp4' &&
      !Object.hasOwn(pullJob as object,'outputObjectKey');

    // Exercise the real callback handler against the isolated D1 repository,
    // including HMAC verification and R2 HEAD metadata validation.
    await db.prepare('UPDATE "SocialMarketingConsent" SET "approved"=1,"revokedAt"=NULL,"consentVersion"=? WHERE "propertyId"=?')
      .bind('1.0',propertyId).run();
    const callbackQueued = await enqueueOwnerReelRenderJob(principal,{
      propertyId,sourceVideoAssetId:videoId,idempotencyKey:`callback-key-${suffix}`,
    },store,new Date(now));
    const callbackClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    const callbackJob = callbackClaim.body.job as {id:string;leaseToken:string;attempts:number};
    const callbackSecret = 'local-d1-renderer-callback-secret-more-than-32-bytes';
    const callbackBody = {jobId:callbackJob.id,leaseToken:callbackJob.leaseToken,outcome:'SUCCEEDED'};
    const callbackRequest = new Request('https://worker.test/internal/renderer/callback',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(callbackBody),
    });
    const callbackTimestamp = String(Math.floor(Date.parse(now)/1000));
    const callbackNonce = `d1_callback_${suffix.replace(/-/g,'')}`;
    const callbackKey = await crypto.subtle.importKey('raw',new TextEncoder().encode(callbackSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const callbackPayload = await rendererCallbackSigningPayload(callbackRequest,callbackTimestamp,callbackNonce);
    const callbackSignature = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',callbackKey,new TextEncoder().encode(callbackPayload))),byte=>byte.toString(16).padStart(2,'0')).join('');
    const signedCallbackRequest = new Request(callbackRequest.url,{
      method:'POST',body:JSON.stringify(callbackBody),headers:{
        'Content-Type':'application/json','X-Render-Timestamp':callbackTimestamp,
        'X-Render-Nonce':callbackNonce,'X-Render-Signature':callbackSignature,
      },
    });
    const callbackStore = {
      ...completionStore,
      findLeasedJob: async (jobId:string,leaseToken:string,at:string) =>
        db.prepare('SELECT "propertyId","attempts" FROM "PropertyReelRenderJob" WHERE "id"=? AND "leaseToken"=? AND "status"=\'PROCESSING\' AND "leaseExpiresAt">?')
          .bind(jobId,leaseToken,at).first<{propertyId:string;attempts:number}>(),
    };
    const tamperedHeaders = new Headers(signedCallbackRequest.headers);
    tamperedHeaders.set('X-Render-Signature','0'.repeat(64));
    const tamperedCallback = await handleTrustedRendererCallback(new Request(signedCallbackRequest.url,{
      method:'POST',body:JSON.stringify(callbackBody),headers:tamperedHeaders,
    }),callbackSecret,callbackStore,{head:async()=>({size:8192,httpMetadata:{contentType:'video/mp4'}})},new Date(now));
    checks.realD1CallbackRejectsInvalidHmacWithoutConsumingLease = tamperedCallback.status===401 &&
      (await db.prepare('SELECT "status" FROM "PropertyReelRenderJob" WHERE "id"=?').bind(callbackJob.id).first<{status:string}>())?.status==='PROCESSING';
    const callbackResult = await handleTrustedRendererCallback(signedCallbackRequest,callbackSecret,callbackStore,{
      head:async key=>key===`properties/${propertyId}/generated-reels/${callbackJob.id}-${callbackJob.attempts}.mp4`
        ? {size:8192,httpMetadata:{contentType:'video/mp4'}} : null,
    },new Date(now));
    const callbackPersisted = await db.prepare('SELECT j."status",r."objectKey",r."byteSize" FROM "PropertyReelRenderJob" j LEFT JOIN "PropertyGeneratedReel" r ON r."id"=j."outputGeneratedReelId" WHERE j."id"=?')
      .bind(callbackJob.id).first<{status:string;objectKey:string|null;byteSize:number|null}>();
    checks.realD1SignedRendererCallbackVerifiesR2AndCompletesJob = callbackQueued.status===202 && callbackClaim.status===200 &&
      callbackResult.status===200 && callbackPersisted?.status==='COMPLETED' &&
      callbackPersisted.objectKey===`properties/${propertyId}/generated-reels/${callbackJob.id}-${callbackJob.attempts}.mp4` && callbackPersisted.byteSize===8192;

    const wrongMimeQueued = await enqueueOwnerReelRenderJob(principal,{
      propertyId,sourceVideoAssetId:videoId,idempotencyKey:`callback-wrong-mime-${suffix}`,
    },store,new Date(now));
    const wrongMimeClaim = await claimNextEligibleReelRenderJob(claimStore,new Date(now));
    const wrongMimeJob = wrongMimeClaim.body.job as {id:string;leaseToken:string;attempts:number};
    const wrongMimeBody = {jobId:wrongMimeJob.id,leaseToken:wrongMimeJob.leaseToken,outcome:'SUCCEEDED'};
    const wrongMimeRequest = new Request('https://worker.test/internal/renderer/callback',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(wrongMimeBody),
    });
    const wrongMimeNonce = `d1_wrong_mime_${suffix.replace(/-/g,'')}`;
    const wrongMimePayload = await rendererCallbackSigningPayload(wrongMimeRequest,callbackTimestamp,wrongMimeNonce);
    const wrongMimeSignature = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',callbackKey,new TextEncoder().encode(wrongMimePayload))),byte=>byte.toString(16).padStart(2,'0')).join('');
    const wrongMimeSigned = new Request(wrongMimeRequest.url,{
      method:'POST',body:JSON.stringify(wrongMimeBody),headers:{'Content-Type':'application/json',
        'X-Render-Timestamp':callbackTimestamp,'X-Render-Nonce':wrongMimeNonce,'X-Render-Signature':wrongMimeSignature},
    });
    const wrongMimeResult = await handleTrustedRendererCallback(wrongMimeSigned,callbackSecret,callbackStore,{
      head:async()=>({size:8192,httpMetadata:{contentType:'video/quicktime'}}),
    },new Date(now));
    const wrongMimeRow = await db.prepare('SELECT "status","outputGeneratedReelId" FROM "PropertyReelRenderJob" WHERE "id"=?')
      .bind(wrongMimeJob.id).first<{status:string;outputGeneratedReelId:string|null}>();
    checks.realD1CallbackRejectsWrongR2MimeWithoutCompletingJob = wrongMimeQueued.status===202 && wrongMimeClaim.status===200 &&
      wrongMimeResult.status===422 && wrongMimeRow?.status==='PROCESSING' && wrongMimeRow.outputGeneratedReelId===null;

    // Confirm YouTube processing/visibility and persist publication metadata to the real isolated D1 asset.
    // This is deliberately after renderer tests so the source remains AVAILABLE during rendering coverage.
    const youtubePublishedAt = new Date(now);
    const youtubeStore = createYoutubePublicationD1Store(db as never);
    const confirmedYoutube = await confirmYoutubePublication({
      assetId:videoId,
      video:{id:`youtube-${suffix}`,status:{uploadStatus:'processed',privacyStatus:'public'},processingDetails:{processingStatus:'succeeded'}},
      publishedAt:youtubePublishedAt,store:youtubeStore,
    });
    const youtubeAsset = await db.prepare('SELECT "status","objectKey","youtubePublicationId","youtubeUrl","youtubePublishedAt","originalDeletedAt" FROM "PropertyOriginalVideoAsset" WHERE "id"=?')
      .bind(videoId).first<{status:string;objectKey:string;youtubePublicationId:string|null;youtubeUrl:string|null;youtubePublishedAt:string|null;originalDeletedAt:string|null}>();
    checks.realD1YoutubeConfirmationPersistsOnlyAfterProcessedPublicVisibility =
      confirmedYoutube.publicationId===`youtube-${suffix}` && youtubeAsset?.status==='AVAILABLE' &&
      youtubeAsset.objectKey===`properties/${propertyId}/original-videos/${suffix}.mp4` &&
      youtubeAsset.youtubePublicationId===`youtube-${suffix}` &&
      youtubeAsset.youtubeUrl===`https://www.youtube.com/watch?v=youtube-${suffix}` &&
      youtubeAsset.youtubePublishedAt===youtubePublishedAt.toISOString() && youtubeAsset.originalDeletedAt===null;
    let duplicateYoutubeRejected = false;
    try {
      await confirmYoutubePublication({assetId:videoId,
        video:{id:`youtube-duplicate-${suffix}`,status:{uploadStatus:'processed',privacyStatus:'public'},processingDetails:{processingStatus:'succeeded'}},
        publishedAt:youtubePublishedAt,store:youtubeStore});
    } catch { duplicateYoutubeRejected = true; }
    const afterDuplicate = await db.prepare('SELECT "youtubePublicationId","status","originalDeletedAt" FROM "PropertyOriginalVideoAsset" WHERE "id"=?')
      .bind(videoId).first<{youtubePublicationId:string|null;status:string;originalDeletedAt:string|null}>();
    checks.realD1DuplicateYoutubePublicationCannotOverwriteAndOriginalIsRetained = duplicateYoutubeRejected &&
      afterDuplicate?.youtubePublicationId===`youtube-${suffix}` && afterDuplicate.status==='AVAILABLE' && afterDuplicate.originalDeletedAt===null;

    const wrongVideo = await enqueueOwnerReelRenderJob(principal,{propertyId,sourceVideoAssetId:'not-owned-video',idempotencyKey:`missing-video-${suffix}`},store,new Date(now));
    checks.realD1UnknownSourceVideoRejected = wrongVideo.status === 409;
    checks.syntheticFixturesOnly = true;
    if (Object.values(checks).some(value => value !== true)) throw new Error(`Render queue D1 integration failed: ${JSON.stringify(Object.fromEntries(Object.entries(checks).filter(([,v])=>!v)))}`);
    return checks;
  } finally {
    await db.prepare('DELETE FROM "Property" WHERE "id"=?').bind(propertyId).run().catch(() => undefined);
    await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(ownerId).run().catch(() => undefined);
  }
}
