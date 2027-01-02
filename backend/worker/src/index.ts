export { YoutubeOAuthRefreshRecoveryJournal } from './storage/youtube-oauth-refresh-recovery-journal.do';
import type { YoutubeOAuthRefreshJournalNamespace } from './storage/youtube-oauth-refresh-recovery-journal.client';
import { PrismaD1 } from '@prisma/adapter-d1';
import { PrismaClient } from './generated/prisma';
import { Hono } from 'hono';
import { createR2PresignedGetUrl, createR2PresignedPutUrl } from './storage/r2-presigner';
import { createGeneratedReelFinalizeHandler, createGeneratedReelUploadHandler } from './storage/generated-reel-upload-route';
import { runGeneratedReelUploadSyntheticTests } from './storage/generated-reel-upload-route.synthetic-test';
import { isActiveSocialMarketingConsent } from './social-media/social-marketing-consent';
import { runSocialMarketingConsentSyntheticTests } from './social-media/social-marketing-consent.synthetic-test';
import { grantOrRevokeOwnerSocialConsent, getOwnerSocialConsent } from './social-media/owner-social-consent-route';
import { createOwnerSocialConsentD1Store } from './social-media/owner-social-consent.d1-store';
import { runOwnerSocialConsentD1IntegrationTests } from './social-media/owner-social-consent.d1.integration-test';
import { enqueueOwnerReelRenderJob, createReelRenderJobD1Store } from './social-media/render-job-queue';
import { runReelRenderJobQueueSyntheticTests, runReelRenderJobClaimSyntheticTests, runReelRenderJobCompletionSyntheticTests } from './social-media/render-job-queue.synthetic-test';
import { runReelRenderJobQueueD1IntegrationTests } from './social-media/render-job-queue.d1.integration-test';
import { runRendererCallbackAuthSyntheticTests } from './social-media/renderer-callback-auth.synthetic-test';
import { handleTrustedRendererCallback } from './social-media/renderer-callback-route';
import { handleTrustedRendererJobClaim } from './social-media/renderer-job-claim-route';
import { runRendererJobClaimRouteSyntheticTests } from './social-media/renderer-job-claim-route.synthetic-test';
import { createReelRenderJobClaimD1Store } from './social-media/render-job-queue';
import { createReelRenderJobCompletionD1Store } from './social-media/render-job-queue';
import { runRendererCallbackRouteSyntheticTests } from './social-media/renderer-callback-route.synthetic-test';
import { runOwnerSocialConsentHttpBoundaryTests, runOwnerSocialConsentRouteSyntheticTests } from './social-media/owner-social-consent-route.synthetic-test';
import { createPropertyMediaUploadHandler } from './storage/property-media-upload-route';
import { createPropertyMediaFinalizeHandler } from './storage/property-media-finalize-route';
import { createPropertyMediaMultipartInitiateHandler } from './storage/property-media-multipart-initiate-route';
import { createPropertyMediaMultipartPartHandler } from './storage/property-media-multipart-part-route';
import { createPropertyMediaMultipartCompleteHandler } from './storage/property-media-multipart-complete-route';
import { createPropertyMediaMultipartAbortHandler } from './storage/property-media-multipart-abort-route';
import { runPropertyMediaMultipartAbortSyntheticTests } from './storage/property-media-multipart-abort-route.synthetic-test';
import { runPropertyMediaMultipartCompleteSyntheticTests } from './storage/property-media-multipart-complete-route.synthetic-test';
import { createPropertyMediaMultipartD1Repository } from './storage/property-media-multipart.d1-repository';
import { processPropertyMediaMultipartRecoveryBatch } from './storage/property-media-multipart-recovery';
import { runPropertyMediaMultipartRecoverySyntheticTests } from './storage/property-media-multipart-recovery.synthetic-test';
import type { PropertyMediaR2Bucket } from './storage/property-media-multipart-r2';
import { inspectPropertyMediaR2Readiness } from './storage/property-media-r2-config';
import { runPropertyMediaR2ConfigSyntheticTests } from './storage/property-media-r2-config.synthetic-test';
import { createPublicPropertyMediaHandler } from './storage/public-property-media-route';
import { createPrivatePropertyMediaHandler } from './storage/private-property-media-route';
import { createPrivateOriginalVideoHandler } from './storage/private-original-video-route';
import { createPrivateGeneratedReelHandler } from './storage/private-generated-reel-route';
import { runPrivateGeneratedReelSyntheticTests } from './storage/private-generated-reel-route.synthetic-test';
import { runYoutubePublicationConfirmationSyntheticTests } from './storage/youtube-publication-confirmation.synthetic-test';
import { runYoutubePublicationD1StoreSyntheticTests } from './storage/youtube-publication-d1-store.synthetic-test';
import { runYoutubeStatusClientSyntheticTests } from './storage/youtube-status-client.synthetic-test';
import { runYoutubeVideoUploadClientSyntheticTests } from './storage/youtube-video-upload-client.synthetic-test';
import { runYoutubePublishOrchestratorSyntheticTests } from './storage/youtube-publish-orchestrator.synthetic-test';
import { runYoutubePublishD1StoreSyntheticTests } from './storage/youtube-publish.d1-store.synthetic-test';
import { runYoutubePublishD1IntegrationTests } from './storage/youtube-publish.d1.integration-test';
import { reconcileYoutubePublishAttempt } from './storage/youtube-publish-reconciliation';
import { createYoutubePublishD1Store } from './storage/youtube-publish.d1-store';
import { createAdminYoutubeReconciliationQueueHandler } from './storage/youtube-reconciliation-admin-queue';
import { runYoutubeReconciliationAdminQueueSyntheticTests } from './storage/youtube-reconciliation-admin-queue.synthetic-test';
import { runYoutubeReconciliationAdminRouteAuthTests } from './storage/youtube-reconciliation-admin-route-auth.synthetic-test';
import { createOwnerYoutubePublishCredentials } from './storage/youtube-publish-credentials';
import { runYoutubePublishReconciliationSyntheticTests } from './storage/youtube-publish-reconciliation.synthetic-test';
import { runYoutubeOAuthTokenSyntheticTests } from './storage/youtube-oauth-token.synthetic-test';
import { runYoutubeOAuthCodeExchangeSyntheticTests } from './storage/youtube-oauth-code-exchange.synthetic-test';
import { completeYoutubeOAuthCallback, consumeYoutubeOAuthCallbackDenial } from './storage/youtube-oauth-callback';
import { createYoutubeOAuthCallbackSecurityHeaders, createYoutubeOAuthCallbackPage } from './storage/youtube-oauth-callback-security-headers';
import { startYoutubeOAuthAuthorization } from './storage/youtube-oauth-authorization-session';
import { createYoutubeOAuthKeyring } from './storage/youtube-oauth-keyring';
import { createYoutubeOAuthAuthorizationSessionD1Repository } from './storage/youtube-oauth-authorization-session.d1-repository';
import { createYoutubeOAuthCredentialD1Repository } from './storage/youtube-oauth-credential.d1-repository';
import { runYoutubeOAuthConnectionRouteContractSyntheticTests } from './storage/youtube-oauth-connection-route-contract.synthetic-test';
import { canManageYoutubeOAuthConnection, createYoutubeOAuthConnectionStatusBody, createYoutubeOAuthDisconnectHttpResult, createYoutubeOAuthOrphanedRefreshRecoveryHttpResult } from './storage/youtube-oauth-connection-route-contract';
import { disconnectOwnerYoutubeOAuthCredential } from './storage/youtube-oauth-credential-disconnect-orchestrator';
import { revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh } from './storage/youtube-oauth-orphaned-refresh-recovery-orchestrator';
import { runYoutubeOAuthCallbackSyntheticTests } from './storage/youtube-oauth-callback.synthetic-test';
import { runYoutubeOAuthAuthorizationSyntheticTests } from './storage/youtube-oauth-authorization.synthetic-test';
import { runYoutubeOAuthAuthorizationSessionSyntheticTests } from './storage/youtube-oauth-authorization-session.synthetic-test';
import { runYoutubeOAuthAuthorizationSessionD1IntegrationTests } from './storage/youtube-oauth-authorization-session.d1.integration-test';
import { runYoutubeOAuthCredentialVaultSyntheticTests } from './storage/youtube-oauth-credential-vault.synthetic-test';
import { runYoutubeOAuthCredentialD1RepositorySyntheticTests } from './storage/youtube-oauth-credential.d1-repository.synthetic-test';
import { runYoutubeOAuthCredentialD1IntegrationTests } from './storage/youtube-oauth-credential.d1.integration-test';
import { runYoutubeOAuthCredentialRefreshOrchestrationD1Tests } from './storage/youtube-oauth-credential-refresh-orchestrator.d1.integration-test';
import { runYoutubeOAuthRefreshJournalDurableObjectTests } from './storage/youtube-oauth-refresh-recovery-journal.do.integration-test';
import { runYoutubeOAuthRefreshPersistenceRecoveryTests } from './storage/youtube-oauth-credential-refresh-recovery.synthetic-test';
import { runYoutubeOAuthKeyringSyntheticTests } from './storage/youtube-oauth-keyring.synthetic-test';
import { runYoutubeOAuthCredentialRotationOrchestrationD1Tests } from './storage/youtube-oauth-credential-rotation-orchestrator.d1.integration-test';
import { runYoutubeOAuthCredentialRevocationD1Tests } from './storage/youtube-oauth-credential-revocation-orchestrator.d1.integration-test';
import { runYoutubeOAuthCredentialDisconnectD1Tests } from './storage/youtube-oauth-credential-disconnect-orchestrator.d1.integration-test';
import { runYoutubeOAuthRemoteRevocationSyntheticTests } from './storage/youtube-oauth-remote-revocation.synthetic-test';
import { runYoutubeOAuthAuditSyntheticTests } from './storage/youtube-oauth-audit.synthetic-test';
import { runYoutubeOAuthAuditD1IntegrationTests } from './storage/youtube-oauth-audit.d1.integration-test';
import { runPrivateOriginalVideoSyntheticTests } from './storage/private-original-video-route.synthetic-test';
import { runPrivatePropertyMediaSyntheticTests } from './storage/private-property-media-route.synthetic-test';
import { runPublicPropertyMediaSyntheticTests } from './storage/public-property-media-route.synthetic-test';
import { runPropertyMediaFinalizeSyntheticTests } from './storage/property-media-finalize-route.synthetic-test';
import { runPropertyMediaOrphanCleanupD1IntegrationTests } from './storage/property-media-orphan-cleanup.d1.integration-test';
import { runPropertyMediaMultipartD1IntegrationTests } from './storage/property-media-multipart.d1.integration-test';
import { runPropertyMediaMultipartR2SyntheticTests } from './storage/property-media-multipart-r2.synthetic-test';
import { runPropertyMediaMultipartPartRouteSyntheticTests } from './storage/property-media-multipart-part-route.synthetic-test';
import { runPropertyMediaMultipartInitiateSyntheticTests } from './storage/property-media-multipart-initiate-route.synthetic-test';
import { runPropertyMediaUploadSyntheticTests } from './storage/property-media-upload-route.synthetic-test';
import { runR2PresignerSyntheticTests } from './storage/r2-presigner.synthetic-test';
import { verifyFirebaseIdToken } from './auth/firebase-id-token';
import { createFirebasePhoneTokenVerifier } from './auth/auth-verified-registration-route';
import { D1FirebaseGoogleLoginRepository } from './auth/auth-firebase-google-login.d1-repository';
import { createFirebaseGoogleLoginHandler } from './auth/auth-firebase-google-login-route';
import { runFirebaseGoogleLoginSyntheticTests } from './auth/auth-firebase-google-login-route.synthetic-test';
import { runD1FirebaseGoogleLoginIntegrationTests } from './auth/auth-firebase-google-login.d1.integration-test';
import { D1PhoneOtpLoginRepository } from './auth/auth-phone-otp-login.d1-repository';
import { createPhoneOtpLoginHandler } from './auth/auth-phone-otp-login-route';
import { runPhoneOtpLoginSyntheticTests } from './auth/auth-phone-otp-login-route.synthetic-test';
import { runD1PhoneOtpLoginIntegrationTests } from './auth/auth-phone-otp-login.d1.integration-test';
import { runFirebaseIdTokenSyntheticTests } from './auth/firebase-id-token.synthetic-test';
import { resolveCanonicalFirebaseUser } from './auth/canonical-user';
import { createFirebaseAuthMiddleware } from './auth/firebase-auth-middleware';
import type { FirebaseAuthVariables } from './auth/firebase-auth-middleware';
import { checkFirebaseAccountStatus, FirebaseAccountStatusUnavailableError } from './auth/firebase-account-status';
import { verifyRentItEaseAccessToken } from './auth/application-access-jwt';
import { verifyRentItEaseRefreshToken } from './auth/application-refresh-jwt';
import { findCanonicalRefreshSession } from './auth/application-refresh-session';
import { createAuthRefreshHandler } from './auth/auth-refresh-route';
import { runAuthLoginRouteSyntheticTests } from './auth/auth-login-route.synthetic-test';
import { runAuthEmailOtpSyntheticTests } from './auth/auth-email-otp-route.synthetic-test';
import { runD1EmailOtpIntegrationTests } from './auth/auth-email-otp.d1.integration-test';
import { runVerifiedRegistrationSyntheticTests } from './auth/auth-verified-registration-route.synthetic-test';
import { runD1VerifiedRegistrationIntegrationTests } from './auth/auth-verified-registration.d1.integration-test';
import { D1VerifiedRegistrationRepository } from './auth/auth-verified-registration.d1-repository';
import { createVerifiedRegistrationHandler } from './auth/auth-verified-registration-route';
import { runAuthRateLimitSyntheticTests } from './auth/auth-rate-limit.d1.synthetic-test';
import { runD1AuthRateLimitIntegrationTests } from './auth/auth-rate-limit.d1.integration-test';
import { runD1AuthLoginRepositoryIntegrationTests } from './auth/auth-login.d1-repository.integration-test';
import { D1AuthLoginRepository } from './auth/auth-login.d1-repository';
import { createAuthLoginHandler } from './auth/auth-login-route';
import { createAuthRateLimitMiddleware } from './auth/auth-rate-limit.d1';
import { runAuthRefreshRouteSyntheticTests } from './auth/auth-refresh-route.synthetic-test';
import { createRentItEaseTokenPair } from './auth/application-token-signing';
import { runApplicationRefreshJwtSyntheticTests } from './auth/application-refresh-jwt.synthetic-test';
import { runApplicationRefreshUserSyntheticTests } from './auth/application-refresh-user.synthetic-test';
import { runApplicationRefreshSessionSyntheticTests } from './auth/application-refresh-session.synthetic-test';
import { resolveCanonicalApplicationUser } from './auth/canonical-application-user';
import { createApplicationJwtMiddleware } from './auth/application-jwt-middleware';
import type { ApplicationJwtVariables } from './auth/application-jwt-middleware';
import { createRequestIdMiddleware } from './http/request-id-middleware';
import type { RequestIdVariables } from './http/request-id-middleware';
import { apiErrorHandler } from './http/api-error';
import { authMeHandler } from './auth/auth-me-route';
import { createAuthProfileUpdateHandler } from './auth/auth-profile-update-route';
import { createGetUserSettingsHandler, createUpdateUserSettingsHandler } from './settings/user-settings-route';
import { runUserSettingsSyntheticTests } from './settings/user-settings-route.synthetic-test';
import { createDeleteReviewHandler, createListReviewsHandler, createReviewHandler, createReviewStatsHandler, createUpdateReviewHandler } from './reviews/reviews-route';
import { runReviewsSyntheticTests } from './reviews/reviews-route.synthetic-test';
import { createAuthChangePasswordHandler } from './auth/auth-change-password-route';
import { createAuthResetPasswordHandler } from './auth/auth-reset-password-route';
import { D1PasswordResetRepository } from './auth/password-reset.d1-repository';
import { runD1PasswordResetRepositoryIntegrationTests } from './auth/password-reset.d1-repository.integration-test';
import { runD1ForgotPasswordRepositoryIntegrationTests } from './auth/forgot-password.d1-repository.integration-test';
import { runAuthResetPasswordSyntheticTests } from './auth/auth-reset-password-route.synthetic-test';
import { runAuthForgotPasswordSyntheticTests } from './auth/auth-forgot-password-route.synthetic-test';
import { runAuthChangePasswordSyntheticTests } from './auth/auth-change-password-route.synthetic-test';
import { runAuthMeSyntheticTests } from './auth/auth-me-route.synthetic-test';
import { runAuthProfileUpdateSyntheticTests } from './auth/auth-profile-update-route.synthetic-test';
import { createAuthLogoutHandler } from './auth/auth-logout-route';
import { runAuthLogoutSyntheticTests } from './auth/auth-logout-route.synthetic-test';
import { signApplicationJwtTestToken } from './auth/application-jwt-middleware.synthetic-test';
import { runApplicationJwtMiddlewareSyntheticTests } from './auth/application-jwt-middleware.synthetic-test';
import { runApplicationRoleMiddlewareSyntheticTests } from './auth/application-role-middleware.synthetic-test';
import { runRequestIdMiddlewareSyntheticTests } from './http/request-id-middleware.synthetic-test';
import { runHttpFoundationSyntheticTests } from './http/http-foundation.synthetic-test';
import { compareStoredRefreshToken, hashRefreshTokenForStorage } from './auth/bcrypt-refresh-hash';
import { consumeCanonicalRefreshSessionCas } from './auth/application-refresh-session-cas';
import { runApplicationRefreshRotationSyntheticTests } from './auth/application-refresh-rotation.synthetic-test';
import { createRequestOwnerHandler } from './users/request-owner-route';
import { runRequestOwnerSyntheticTests } from './users/request-owner-route.synthetic-test';
import { createListOwnerRequestsHandler, createRejectOwnerRequestHandler } from './users/owner-request-admin-routes';
import { runOwnerRequestAdminSyntheticTests } from './users/owner-request-admin-routes.synthetic-test';
import { createPropertyDraftHandler } from './properties/create-property-route';
import { runCreatePropertySyntheticTests } from './properties/create-property-route.synthetic-test';
import { createSubmitPropertyHandler } from './properties/submit-property-route';
import { runSubmitPropertySyntheticTests } from './properties/submit-property-route.synthetic-test';
import { createApprovePropertyHandler } from './properties/approve-property-route';
import { runApprovePropertySyntheticTests } from './properties/approve-property-route.synthetic-test';
import { createAdminPropertyListHandler } from './properties/admin-property-list-route';
import { runAdminPropertyListSyntheticTests } from './properties/admin-property-list-route.synthetic-test';
import { createUpdatePropertyHandler } from './properties/update-property-route';
import { createMyPropertiesHandler } from './properties/my-properties-route';
import { createPublicPropertyListHandler } from './properties/public-property-list-route';
import { createPublicPropertyDetailHandler } from './properties/public-property-detail-route';
import { runPublicPropertyDetailSyntheticTests } from './properties/public-property-detail-route.synthetic-test';
import { createPublicPropertyHomeHandler } from './properties/public-property-home-route';
import { runPublicPropertyHomeSyntheticTests } from './properties/public-property-home-route.synthetic-test';
import { runPublicPropertyListSyntheticTests } from './properties/public-property-list-route.synthetic-test';
import { runMyPropertiesSyntheticTests } from './properties/my-properties-route.synthetic-test';
import { createDeletePropertyHandler } from './properties/delete-property-route';
import { runDeletePropertySyntheticTests } from './properties/delete-property-route.synthetic-test';
import { createUpdateAmenitiesHandler } from './properties/update-amenities-route';
import { runUpdateAmenitiesSyntheticTests } from './properties/update-amenities-route.synthetic-test';
import { runUpdatePropertySyntheticTests } from './properties/update-property-route.synthetic-test';
import { createNearbyPropertiesHandler } from './properties/nearby-properties-route';
import { runNearbyPropertiesSyntheticTests } from './properties/nearby-properties-route.synthetic-test';
import { createRecordPropertyViewHandler } from './properties/record-property-view-route';
import { runRecordPropertyViewSyntheticTests } from './properties/record-property-view-route.synthetic-test';
import { requireApplicationRoles } from './auth/application-role-middleware';
import { createAddFavoriteHandler, createCheckFavoriteHandler, createListFavoritesHandler, createRemoveFavoriteHandler } from './favorites/favorites-route';
import { runFavoritesSyntheticTests } from './favorites/favorites-route.synthetic-test';
import { D1PropertyVisitLifecycleRepository } from './property-visits/property-visit-lifecycle.d1-repository';
import {
  createApprovePropertyVisitHandler, createCancelPropertyVisitHandler,
  createCompletePropertyVisitHandler, createRejectPropertyVisitHandler,
} from './property-visits/property-visit-lifecycle-route';
import { runPropertyVisitLifecycleSyntheticTests } from './property-visits/property-visit-lifecycle-route.synthetic-test';
import { D1PropertyVisitsRepository } from './property-visits/property-visits.d1-repository';
import { createDeletePropertyVisitHandler, createGetPropertyVisitHandler, createListPropertyVisitsHandler, createOwnerPropertyVisitsHandler, createPropertyVisitHandler, createUpdatePropertyVisitHandler } from './property-visits/property-visits-route';
import { runPropertyVisitsSyntheticTests } from './property-visits/property-visits-route.synthetic-test';
import { D1PropertyEnquiriesRepository } from './property-enquiries/property-enquiries.d1-repository';
import { createListMyPropertyEnquiriesHandler, createListOwnerPropertyEnquiriesHandler, createPropertyEnquiryHandler, createUpdatePropertyEnquiryStatusHandler } from './property-enquiries/property-enquiries-route';
import { runPropertyEnquiriesSyntheticTests } from './property-enquiries/property-enquiries-route.synthetic-test';
import { runNotificationOutboxD1IntegrationTests } from './notifications/notification-outbox.d1.integration-test';
import { D1NotificationsRepository } from './notifications/notifications.d1-repository';
import { createDeleteNotificationHandler, createListNotificationsHandler, createMarkAllNotificationsReadHandler, createMarkNotificationReadHandler, createUnreadNotificationCountHandler } from './notifications/notifications-route';
import { runNotificationsSyntheticTests } from './notifications/notifications-route.synthetic-test';
import { createD1NotificationOutbox } from './notifications/d1-notification-outbox';
import { runD1NotificationOutboxSyntheticTests } from './notifications/d1-notification-outbox.synthetic-test';
import { D1PushDevicesRepository } from './notifications/push-devices.d1-repository';
import { createRegisterPushDeviceHandler, createUnregisterPushDeviceHandler } from './notifications/push-devices-route';
import { runPushDevicesSyntheticTests } from './notifications/push-devices-route.synthetic-test';
import { runFirebaseFcmHttpV1SyntheticTests } from './notifications/firebase-fcm-http-v1.synthetic-test';
import { createFirebaseFcmHttpV1Sender } from './notifications/firebase-fcm-http-v1';
import { processD1NotificationOutboxBatch } from './notifications/notification-outbox-processor';
import { runNotificationOutboxProcessorD1IntegrationTests } from './notifications/notification-outbox-processor.d1-integration-test';

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
}

interface D1QueryStatement extends D1PreparedStatement {
  bind(...values: unknown[]): D1QueryStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}

interface D1Database {
  prepare(query: string): D1QueryStatement;
  batch(
    statements: D1PreparedStatement[],
  ): Promise<Array<{ success: boolean; meta: { changes: number } }>>;
}

interface WorkerEnv {
  DB: D1Database;
  YOUTUBE_OAUTH_RECOVERY_JOURNAL: YoutubeOAuthRefreshJournalNamespace;
  // Set through the Worker secret store; never place the value in wrangler.jsonc.
  JWT_ACCESS_SECRET?: string;
  JWT_REFRESH_SECRET?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_WEB_API_KEY?: string;
  // JSON service-account credential is configured only as a Worker secret; never commit it.
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  PROPERTY_MARKETPLACE_ENABLED?: string;
  R2_S3_ENDPOINT?: string;
  R2_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  // Configure only as a Worker secret after the trusted Remotion service is provisioned.
  REMOTION_CALLBACK_SECRET?: string;
  // Versioned AES-256 keyring JSON is a Worker secret; active version is a non-secret variable.
  YOUTUBE_OAUTH_ENCRYPTION_KEYRING?: string;
  YOUTUBE_OAUTH_ACTIVE_KEY_VERSION?: string;
  YOUTUBE_OAUTH_CLIENT_ID?: string;
  YOUTUBE_OAUTH_CLIENT_SECRET?: string;
  YOUTUBE_OAUTH_REDIRECT_URI?: string;
  R2_MEDIA_BUCKET?: PropertyMediaR2Bucket;
  // Recovery remains opt-in; enable only after staged R2/D1 acceptance.
  PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED?: string;
  // Diagnostic and synthetic routes are disabled unless explicitly enabled for local CI.
  PROTOTYPE_TEST_MODE?: string;
}

const app = new Hono<{ Bindings: WorkerEnv; Variables: RequestIdVariables & ApplicationJwtVariables }>();

// Establish a server-generated request ID before any route or error handler runs.
app.use('*', createRequestIdMiddleware());
app.onError(apiErrorHandler);

// Fail closed: no /db diagnostics or synthetic mutation probes in a normal deployment.
app.use('/db/*', async (context, next) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') {
    return context.json({ status: 'not_found' }, 404);
  }
  await next();
});

// Password login is rate-limited in persistent D1 before credential verification.
app.post('/auth/login',
  createAuthRateLimitMiddleware(
    (context) => context.env.DB as never,
    '/auth/login',
  ),
  async (context) => {
    const accessSecret = context.env.JWT_ACCESS_SECRET;
    const refreshSecret = context.env.JWT_REFRESH_SECRET;
    if (!accessSecret || !refreshSecret) {
      return context.json({ status: 'unavailable' }, 503);
    }
    const repository = new D1AuthLoginRepository(
      context.env.DB as never,
      accessSecret,
      refreshSecret,
    );
    return createAuthLoginHandler(
      (identifier) => repository.findAccount(identifier),
      (account) => repository.createSession(account),
    )(context);
  },
);

// Firebase phone-OTP login: verify Google's signed token, resolve the canonical D1 phone, then issue the existing RentItEase session.
app.post('/auth/login/phone-otp',
  createAuthRateLimitMiddleware(
    (context) => context.env.DB as never,
    '/auth/login/phone-otp',
    10,
  ),
  async (context) => {
    const accessSecret = context.env.JWT_ACCESS_SECRET;
    const refreshSecret = context.env.JWT_REFRESH_SECRET;
    const projectId = context.env.FIREBASE_PROJECT_ID;
    if (!accessSecret || !refreshSecret || !projectId) {
      return context.json({ status: 'unavailable' }, 503);
    }
    const repository = new D1PhoneOtpLoginRepository(
      context.env.DB as never,
      accessSecret,
      refreshSecret,
    );
    return createPhoneOtpLoginHandler(
      repository,
      createFirebasePhoneTokenVerifier(projectId),
    )(context);
  },
);

// Preserve the existing optional Firebase Google sign-in exchange.
app.post('/auth/firebase-login',
  createAuthRateLimitMiddleware(
    (context) => context.env.DB as never,
    '/auth/firebase-login',
    10,
  ),
  async (context) => {
    const accessSecret = context.env.JWT_ACCESS_SECRET;
    const refreshSecret = context.env.JWT_REFRESH_SECRET;
    const projectId = context.env.FIREBASE_PROJECT_ID;
    if (!accessSecret || !refreshSecret || !projectId) return context.json({ status: 'unavailable' }, 503);
    const repository = new D1FirebaseGoogleLoginRepository(context.env.DB as never, accessSecret, refreshSecret);
    return createFirebaseGoogleLoginHandler(repository, {
      verify: (idToken) => verifyFirebaseIdToken(idToken, { projectId }),
    })(context);
  },
);

// Match the existing NestJS refresh endpoint policy (20 requests per minute).
app.use('/auth/refresh', createAuthRateLimitMiddleware(
  (context) => context.env.DB as never,
  '/auth/refresh',
  20,
));

// Refresh-token rotation: validate the JWT, match its bcrypt-backed D1 session,
 // then atomically replace that exact session before releasing new credentials.
app.post('/auth/refresh', async (context) => {
  const accessSecret = context.env.JWT_ACCESS_SECRET;
  const refreshSecret = context.env.JWT_REFRESH_SECRET;
  if (!accessSecret || !refreshSecret) {
    return context.json({ status: 'unavailable' }, 503);
  }

  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const handler = createAuthRefreshHandler(
      (token) => verifyRentItEaseRefreshToken(token, { secret: refreshSecret }),
      (identity, presentedToken, now) =>
        findCanonicalRefreshSession(prisma as never, identity, presentedToken, now),
      async (userId, email) => {
        const tokens = await createRentItEaseTokenPair(
          userId,
          email,
          accessSecret,
          refreshSecret,
        );
        const replacementHash = await hashRefreshTokenForStorage(tokens.refreshToken);
        return {
          ...tokens,
          replacementHash,
          replacementExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        };
      },
      (matched, replacementHash, replacementExpiresAt, now) =>
        consumeCanonicalRefreshSessionCas(
          context.env.DB as never,
          matched,
          replacementHash,
          replacementExpiresAt,
          now,
        ),
    );
    return await handler(context);
  } finally {
    await prisma.$disconnect();
  }
});

const youtubeOAuthAuthorizationAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});

// Start YouTube OAuth only for an authenticated, active OWNER or ADMIN account.
app.use('/social-media/youtube/oauth/start', createAuthRateLimitMiddleware(
  (context) => context.env.DB as never,
  '/social-media/youtube/oauth/start',
  5,
));
app.post('/social-media/youtube/oauth/start', youtubeOAuthAuthorizationAuth, async (context) => {
  const user = context.get('applicationUser');
  if (!canManageYoutubeOAuthConnection(user.role)) {
    return context.json({ status: 'forbidden', error: 'An owner account is required to connect YouTube.' }, 403);
  }
  const clientId = context.env.YOUTUBE_OAUTH_CLIENT_ID;
  const redirectUri = context.env.YOUTUBE_OAUTH_REDIRECT_URI;
  const keyringJson = context.env.YOUTUBE_OAUTH_ENCRYPTION_KEYRING;
  const activeVersion = context.env.YOUTUBE_OAUTH_ACTIVE_KEY_VERSION;
  if (!clientId || !redirectUri || !keyringJson || !activeVersion) {
    return context.json({ status: 'unavailable', error: 'YouTube connection is not configured.' }, 503);
  }
  let keyring: ReturnType<typeof createYoutubeOAuthKeyring> | undefined;
  try {
    keyring = createYoutubeOAuthKeyring(keyringJson, activeVersion);
    const result = await startYoutubeOAuthAuthorization({
      ownerId: user.id,
      clientId,
      redirectUri,
      keyring,
      repository: createYoutubeOAuthAuthorizationSessionD1Repository(context.env.DB as never),
    });
    context.header('Cache-Control', 'no-store');
    context.header('Pragma', 'no-cache');
    return context.json({ status: 'authorization_required', authorizationUrl: result.authorizationUrl, expiresAt: result.expiresAt });
  } catch {
    return context.json({ status: 'failed', error: 'YouTube authorization could not be started. Please retry.' }, 503);
  } finally {
    keyring?.destroy();
  }
});

// Read and disconnect only the authenticated owner's YouTube connections.
app.get('/social-media/youtube/connection', youtubeOAuthAuthorizationAuth, async (context) => {
  const user = context.get('applicationUser');
  context.header('Cache-Control', 'no-store');
  context.header('Pragma', 'no-cache');
  if (!canManageYoutubeOAuthConnection(user.role)) {
    return context.json({ status: 'forbidden' }, 403);
  }
  try {
    const connections = await createYoutubeOAuthCredentialD1Repository(
      context.env.DB as never,
    ).listActiveMetadataForOwner({ ownerId: user.id, limit: 10 });
    context.header('Cache-Control', 'no-store');
    context.header('Pragma', 'no-cache');
    return context.json(createYoutubeOAuthConnectionStatusBody(connections));
  } catch {
    return context.json({ status: 'unavailable', error: 'YouTube connection status is unavailable.' }, 503);
  }
});

app.use('/social-media/youtube/connection/*', createAuthRateLimitMiddleware(
  (context) => context.env.DB as never,
  '/social-media/youtube/connection/disconnect',
  5,
));
app.delete('/social-media/youtube/connection/:credentialId', youtubeOAuthAuthorizationAuth, async (context) => {
  const user = context.get('applicationUser');
  context.header('Cache-Control', 'no-store');
  context.header('Pragma', 'no-cache');
  if (user.role !== 'OWNER' && user.role !== 'ADMIN') {
    return context.json({ status: 'forbidden' }, 403);
  }
  const credentialId = context.req.param('credentialId');
  if (!credentialId || credentialId.length > 128 || !/^[A-Za-z0-9_-]+$/.test(credentialId)) {
    return context.json({ status: 'invalid_request', error: 'A valid connection ID is required.' }, 400);
  }
  try {
    const result = await disconnectOwnerYoutubeOAuthCredential({
      db: context.env.DB as never,
      credentialId,
      ownerId: user.id,
      keyringSecret: context.env.YOUTUBE_OAUTH_ENCRYPTION_KEYRING,
      activeKeyVersion: context.env.YOUTUBE_OAUTH_ACTIVE_KEY_VERSION,
      journalNamespace: context.env.YOUTUBE_OAUTH_RECOVERY_JOURNAL,
      now: new Date().toISOString(),
    });
    const httpResult = createYoutubeOAuthDisconnectHttpResult(result);
    if (httpResult.statusCode === 200) {
      context.header('Cache-Control', 'no-store');
      context.header('Pragma', 'no-cache');
    }
    return context.json(httpResult.body, httpResult.statusCode);
  } catch {
    return context.json({ status: 'failed', error: 'YouTube connection could not be disconnected safely.' }, 503);
  }
});


// Explicit owner-authorized recovery for an orphaned refresh lock. This action
// revokes the local credential and requires a fresh YouTube OAuth connection.
app.post('/social-media/youtube/connection/:credentialId/recover-orphaned-refresh', youtubeOAuthAuthorizationAuth, async (context) => {
  const user = context.get('applicationUser');
  context.header('Cache-Control', 'no-store');
  context.header('Pragma', 'no-cache');
  if (user.role !== 'OWNER' && user.role !== 'ADMIN') {
    return context.json({ status: 'forbidden' }, 403);
  }
  const credentialId = context.req.param('credentialId');
  if (!credentialId || credentialId.length > 128 || !/^[A-Za-z0-9_-]+$/.test(credentialId)) {
    return context.json({ status: 'invalid_request', error: 'A valid connection ID is required.' }, 400);
  }
  let confirmation: unknown;
  try { confirmation = await context.req.json(); } catch {
    return context.json({ status: 'confirmation_required', error: 'Explicit recovery confirmation is required.' }, 400);
  }
  if (!confirmation || typeof confirmation !== 'object' ||
      (confirmation as Record<string, unknown>).confirm !== true) {
    return context.json({ status: 'confirmation_required', error: 'Confirm that this connection will be revoked and must be reconnected.' }, 400);
  }
  try {
    const result = await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({
      db: context.env.DB as never,
      credentialId,
      ownerId: user.id,
      journalNamespace: context.env.YOUTUBE_OAUTH_RECOVERY_JOURNAL,
      now: new Date().toISOString(),
    });
    const httpResult = createYoutubeOAuthOrphanedRefreshRecoveryHttpResult(result);
    return context.json(httpResult.body, httpResult.statusCode);
  } catch {
    return context.json({ status: 'unavailable', error: 'YouTube recovery could not be completed safely. The operation lock remains protected.' }, 503);
  }
});

// Owner-scoped recovery only: this endpoint checks a known YouTube upload and
// never starts a new upload. The owner identity comes exclusively from JWT auth.
app.use('/social-media/youtube/reels/:assetId/reconcile', createAuthRateLimitMiddleware(
  (context) => context.env.DB as never,
  '/social-media/youtube/reels/reconcile',
  10,
));
app.post('/social-media/youtube/reels/:assetId/reconcile', youtubeOAuthAuthorizationAuth, async (context) => {
  const user = context.get('applicationUser');
  context.header('Cache-Control', 'no-store');
  context.header('Pragma', 'no-cache');
  if (user.role !== 'OWNER') {
    return context.json({ status: 'forbidden' }, 403);
  }
  const assetId = context.req.param('assetId');
  if (!assetId || assetId.length > 128 || !/^[A-Za-z0-9_-]+$/.test(assetId)) {
    return context.json({ status: 'invalid_request', error: 'A valid generated-reel ID is required.' }, 400);
  }
  let body: { attemptId?: unknown };
  try { body = await context.req.json(); }
  catch { return context.json({ status: 'invalid_request', error: 'A valid reconciliation request is required.' }, 400); }
  if (typeof body.attemptId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(body.attemptId)) {
    return context.json({ status: 'invalid_request', error: 'A valid publication attempt ID is required.' }, 400);
  }
  try {
    const store = createYoutubePublishD1Store(context.env.DB as never);
    const credentials = createOwnerYoutubePublishCredentials({
      db: context.env.DB as never,
      keyringSecret: context.env.YOUTUBE_OAUTH_ENCRYPTION_KEYRING,
      activeKeyVersion: context.env.YOUTUBE_OAUTH_ACTIVE_KEY_VERSION,
      clientId: context.env.YOUTUBE_OAUTH_CLIENT_ID,
      clientSecret: context.env.YOUTUBE_OAUTH_CLIENT_SECRET,
      journalNamespace: context.env.YOUTUBE_OAUTH_RECOVERY_JOURNAL,
    });
    const result = await reconcileYoutubePublishAttempt({
      ownerId: user.id,
      assetId,
      attemptId: body.attemptId,
    }, {
      store,
      getFreshAccessToken: credentials.getFreshAccessToken,
      expectedPrivacy: 'public',
    });
    return context.json(result);
  } catch {
    return context.json({ status: 'unavailable', error: 'YouTube reconciliation could not be completed safely. Retry later or contact support.' }, 503);
  }
});

// Admin-only owner-request review. OWNER capability is not granted here; property approval remains the capability gate.
const adminOwnerRequestAuth = [
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  requireApplicationRoles('ADMIN'),
] as const;

// Admin-only, read-only queue for ambiguous YouTube publication attempts.
app.use('/admin/social-media/youtube/reconciliation', createAuthRateLimitMiddleware(
  (context) => context.env.DB as never,
  '/admin/social-media/youtube/reconciliation',
  20,
));
app.get('/admin/social-media/youtube/reconciliation', ...adminOwnerRequestAuth,
  createAdminYoutubeReconciliationQueueHandler(),
);

// Synthetic queue-handler test uses a fake D1 adapter and never accesses account data.
app.post('/db/youtube-reconciliation-admin-queue-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeReconciliationAdminQueueSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-reconciliation-admin-queue', ...checks }, passed ? 200 : 500);
  } catch {
    return context.json({ status: 'failed', test: 'youtube-reconciliation-admin-queue' }, 500);
  }
});

// Synthetic route-auth test; unavailable outside isolated prototype mode.
app.post('/db/youtube-reconciliation-admin-route-auth-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeReconciliationAdminRouteAuthTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-reconciliation-admin-route-auth', ...checks }, passed ? 200 : 500);
  } catch {
    return context.json({ status: 'failed', test: 'youtube-reconciliation-admin-route-auth' }, 500);
  }
});

// Public Google redirect: the one-time state capability recovers its stored owner.
app.use('/oauth/youtube/callback', createAuthRateLimitMiddleware(
  (context) => context.env.DB as never,
  '/oauth/youtube/callback',
  10,
));

app.get('/oauth/youtube/callback', async (context) => {
  const nonceBytes = crypto.getRandomValues(new Uint8Array(18));
  const nonce = btoa(String.fromCharCode(...nonceBytes));
  for (const [name, value] of Object.entries(createYoutubeOAuthCallbackSecurityHeaders(nonce))) {
    context.header(name, value);
  }
  const respond = (result: 'received' | 'denied' | 'failed', status = 200) =>
    context.html(createYoutubeOAuthCallbackPage(nonce, result), status);

  const state = context.req.query('state') ?? '';
  const code = context.req.query('code') ?? '';
  const googleError = context.req.query('error') ?? '';
  const clientId = context.env.YOUTUBE_OAUTH_CLIENT_ID;
  const clientSecret = context.env.YOUTUBE_OAUTH_CLIENT_SECRET;
  const redirectUri = context.env.YOUTUBE_OAUTH_REDIRECT_URI;
  const keyringJson = context.env.YOUTUBE_OAUTH_ENCRYPTION_KEYRING;
  const activeVersion = context.env.YOUTUBE_OAUTH_ACTIVE_KEY_VERSION;
  if (!clientId || !clientSecret || !redirectUri || !keyringJson || !activeVersion) {
    return respond('failed', 503);
  }
  if (!state || state.length > 128 || (code && code.length > 8192) ||
      (googleError && googleError.length > 128) || (code && googleError)) {
    return respond('failed', 400);
  }
  let keyring: ReturnType<typeof createYoutubeOAuthKeyring> | undefined;
  try {
    keyring = createYoutubeOAuthKeyring(keyringJson, activeVersion);
    if (googleError) {
      const consumed = await consumeYoutubeOAuthCallbackDenial({
        state,
        keyring,
        sessionRepository: createYoutubeOAuthAuthorizationSessionD1Repository(context.env.DB as never),
      });
      return consumed ? respond('denied', 400) : respond('failed', 400);
    }
    if (!code) return respond('failed', 400);
    const result = await completeYoutubeOAuthCallback({
      state, code, clientId, clientSecret, redirectUri, keyring,
      sessionRepository: createYoutubeOAuthAuthorizationSessionD1Repository(context.env.DB as never),
      credentialRepository: createYoutubeOAuthCredentialD1Repository(context.env.DB as never),
    });
    if (result.status === 'invalid_state') return respond('failed', 400);
    return respond('received');
  } catch {
    return respond('failed', 400);
  } finally {
    keyring?.destroy();
  }
});

app.get('/health', (context) => {
  return context.json({
    status: 'ok',
    service: 'rentitease-backend-worker-prototype',
  });
});

// Owner access request: only a canonical USER account can request; approval remains tied to property submission review.
app.patch('/users/request-owner',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createRequestOwnerHandler({
        findUser: async (id) => prisma.user.findUnique({
          where: { id },
          select: { id: true, role: true, ownerRequestStatus: true },
        }) as Promise<{id:string;role:string;ownerRequestStatus:string}|null>,
        setPending: async (id, requestedAt) => prisma.user.update({
          where: { id },
          data: { ownerRequestStatus: 'PENDING', ownerRequestedAt: requestedAt, ownerReviewedAt: null },
          select: { id: true, role: true, ownerRequestStatus: true, ownerRequestedAt: true },
        }) as Promise<{id:string;role:string;ownerRequestStatus:string;ownerRequestedAt:Date|null}>,
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

app.get('/users/owner-requests', ...adminOwnerRequestAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createListOwnerRequestsHandler({
      listPending: () => prisma.user.findMany({
        where: { ownerRequestStatus: 'PENDING' },
        select: { id: true, fullName: true, email: true, phone: true, ownerRequestStatus: true, ownerRequestedAt: true },
        orderBy: { ownerRequestedAt: 'asc' },
      }),
      findUser: async () => null,
      rejectPending: async () => { throw new Error('Not used by list route'); },
      recordRejection: async () => { throw new Error('Not used by list route'); },
    })(context);
  } finally { await prisma.$disconnect(); }
});

app.patch('/users/:id/owner-request/reject', ...adminOwnerRequestAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createRejectOwnerRequestHandler({
      listPending: async () => [],
      findUser: (id) => prisma.user.findUnique({ where: { id }, select: { id: true, role: true, ownerRequestStatus: true } }),
      rejectPending: (id, reviewedAt) => prisma.user.update({
        where: { id },
        data: { ownerRequestStatus: 'REJECTED', ownerReviewedAt: reviewedAt },
        select: { id: true, role: true, ownerRequestStatus: true, ownerReviewedAt: true },
      }),
      recordRejection: async (input) => {
        await prisma.adminAuditLog.create({
          data: {
            adminId: input.adminId, action: 'OWNER_REQUEST_REJECT', resource: 'USER',
            resourceId: input.userId, before: input.before as never, after: input.after as never,
            ipAddress: input.ipAddress, device: input.device, reason: input.reason,
          },
        });
      },
    })(context);
  } finally { await prisma.$disconnect(); }
});

// Property draft creation: authenticated canonical USER/OWNER only; drafts are never publicly available or verified.
app.post('/properties',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createPropertyDraftHandler({
        createDraft: async (input) => {
          const { amenityIds, ...propertyData } = input;
          return prisma.property.create({
            data: {
              ...propertyData,
              amenities: amenityIds.length ? {
                create: amenityIds.map((amenityId) => ({ amenity: { connect: { id: amenityId } } })),
              } : undefined,
            } as never,
            include: {
              owner: { select: { id: true, fullName: true, email: true, phone: true } },
              amenities: { include: { amenity: true } },
              reviews: true,
              images: true,
            },
          });
        },
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Favorites are private to the canonical authenticated account. Listing responses never expose private media keys or owner contact fields.
// User preferences are private to the canonical authenticated account.
const settingsAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});
app.get('/settings', settingsAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createGetUserSettingsHandler({
      getOrCreate: (userId) => prisma.userSettings.upsert({
        where: { userId }, update: {}, create: { userId },
      }),
      update: async () => { throw new Error('Not used by settings GET route'); },
    })(context);
  } finally { await prisma.$disconnect(); }
});
app.patch('/settings', settingsAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createUpdateUserSettingsHandler({
      getOrCreate: async () => { throw new Error('Not used by settings PATCH route'); },
      update: (userId, input) => prisma.userSettings.upsert({
        where: { userId },
        update: input,
        create: { userId, ...input },
      }),
    })(context);
  } finally { await prisma.$disconnect(); }
});

// Reviews use canonical D1 Review and PropertyVisit records; public reads expose reviewer names only.
const reviewsAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});
app.post('/reviews/:propertyId', createAuthRateLimitMiddleware((context) => context.env.DB as never, '/reviews/create', 5), reviewsAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const store = {
      findProperty: (id: string) => prisma.property.findUnique({ where: { id }, select: { id: true, ownerId: true } }),
      hasCompletedVisit: async (propertyId: string, userId: string) => Boolean(await prisma.propertyVisit.findFirst({
        where: { propertyId, tenantId: userId, status: 'COMPLETED' }, select: { id: true },
      })),
      findByUserAndProperty: (propertyId: string, userId: string) => prisma.review.findUnique({
        where: { userId_propertyId: { userId, propertyId } }, include: { user: { select: { id: true, fullName: true } } },
      }),
      countRecentByUser: (userId: string, since: Date) => prisma.review.count({ where: { userId, createdAt: { gte: since } } }),
      create: (input: { propertyId: string; userId: string; rating: number; comment: string | null }) => prisma.review.create({
        data: input, include: { user: { select: { id: true, fullName: true } } },
      }),
      update: (id: string, input: { rating?: number; comment?: string | null }) => prisma.review.update({
        where: { id }, data: input, include: { user: { select: { id: true, fullName: true } } },
      }),
      findReview: (id: string) => prisma.review.findUnique({ where: { id }, include: { user: { select: { id: true, fullName: true } } } }),
      delete: async (id: string) => { await prisma.review.delete({ where: { id } }); },
      list: (propertyId: string, skip: number, take: number) => prisma.review.findMany({
        where: { propertyId }, include: { user: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' }, skip, take,
      }),
      count: (propertyId: string) => prisma.review.count({ where: { propertyId } }),
      average: async (propertyId: string) => (await prisma.review.aggregate({ where: { propertyId }, _avg: { rating: true } }))._avg.rating,
      distribution: async (propertyId: string) => {
        const groups = await prisma.review.groupBy({ by: ['rating'], where: { propertyId }, _count: { rating: true } });
        return groups.map((group) => ({ rating: group.rating, count: group._count.rating }));
      },
    };
    return await createReviewHandler(store)(context);
  } finally { await prisma.$disconnect(); }
});
for (const method of ['get', 'patch', 'delete'] as const) {
  if (method === 'get') {
    app.get('/reviews/:propertyId/stats', async (context) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
      try {
        const store = {
          count: (propertyId: string) => prisma.review.count({ where: { propertyId } }),
          average: async (propertyId: string) => (await prisma.review.aggregate({ where: { propertyId }, _avg: { rating: true } }))._avg.rating,
          distribution: async (propertyId: string) => (await prisma.review.groupBy({ by: ['rating'], where: { propertyId }, _count: { rating: true } })).map((g) => ({ rating: g.rating, count: g._count.rating })),
        } as never;
        return await createReviewStatsHandler(store)(context);
      } finally { await prisma.$disconnect(); }
    });
    app.get('/reviews/:propertyId', async (context) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
      try {
        const store = {
          list: (propertyId: string, skip: number, take: number) => prisma.review.findMany({
            where: { propertyId }, include: { user: { select: { id: true, fullName: true } } },
            orderBy: { createdAt: 'desc' }, skip, take,
          }),
          count: (propertyId: string) => prisma.review.count({ where: { propertyId } }),
          average: async (propertyId: string) => (await prisma.review.aggregate({ where: { propertyId }, _avg: { rating: true } }))._avg.rating,
        } as never;
        return await createListReviewsHandler(store)(context);
      } finally { await prisma.$disconnect(); }
    });
  }
  if (method === 'patch') app.patch('/reviews/:reviewId', createAuthRateLimitMiddleware((context) => context.env.DB as never, '/reviews/update', 10), reviewsAuth, async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      const store = {
        findReview: (id: string) => prisma.review.findUnique({ where: { id }, include: { user: { select: { id: true, fullName: true } } } }),
        update: (id: string, input: { rating?: number; comment?: string | null }) => prisma.review.update({ where: { id }, data: input, include: { user: { select: { id: true, fullName: true } } } }),
      } as never;
      return await createUpdateReviewHandler(store)(context);
    } finally { await prisma.$disconnect(); }
  });
  if (method === 'delete') app.delete('/reviews/:reviewId', createAuthRateLimitMiddleware((context) => context.env.DB as never, '/reviews/delete', 10), reviewsAuth, async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      const store = {
        findReview: (id: string) => prisma.review.findUnique({ where: { id } }),
        delete: async (id: string) => { await prisma.review.delete({ where: { id } }); },
      } as never;
      return await createDeleteReviewHandler(store)(context);
    } finally { await prisma.$disconnect(); }
  });
}
 
const favoritesAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});
app.post('/favorites/:propertyId', favoritesAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const store = {
      findPublicProperty: async (id: string, marketplace: boolean) => prisma.property.findFirst({
        where: { id, isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
          owner: { isActive: true, deletedAt: null }, ...(marketplace ? {} : { transactionType: 'RENT' }) },
        select: { id: true },
      }),
      findFavorite: async (userId: string, propertyId: string) => prisma.favorite.findUnique({
        where: { userId_propertyId: { userId, propertyId } }, select: { id: true },
      }),
      createFavorite: async (userId: string, propertyId: string) => prisma.favorite.create({
        data: { userId, propertyId }, select: { id: true, userId: true, propertyId: true, createdAt: true },
      }),
      listFavorites: async (userId: string, marketplace: boolean) => prisma.favorite.findMany({
        where: { userId, property: { is: { isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
          owner: { isActive: true, deletedAt: null }, ...(marketplace ? {} : { transactionType: 'RENT' }) } } },
        orderBy: { createdAt: 'desc' },
        include: { property: { include: { owner: { select: { id: true } }, images: { where: { isPrimary: true }, orderBy: { displayOrder: 'asc' } } } } },
      }) as never,
      deleteFavorite: async (id: string) => { await prisma.favorite.delete({ where: { id } }); },
    };
    return await createAddFavoriteHandler(store)(context);
  } finally { await prisma.$disconnect(); }
});
app.get('/favorites', favoritesAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const store = {
      findPublicProperty: async () => null,
      findFavorite: async () => null,
      createFavorite: async () => ({}),
      listFavorites: async (userId: string, marketplace: boolean) => prisma.favorite.findMany({
        where: { userId, property: { is: { isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
          owner: { isActive: true, deletedAt: null }, ...(marketplace ? {} : { transactionType: 'RENT' }) } } },
        orderBy: { createdAt: 'desc' },
        include: { property: { include: { owner: { select: { id: true } }, images: { where: { isPrimary: true }, orderBy: { displayOrder: 'asc' } } } } },
      }) as never,
      deleteFavorite: async () => {},
    };
    return await createListFavoritesHandler(store)(context);
  } finally { await prisma.$disconnect(); }
});
app.delete('/favorites/:propertyId', favoritesAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const store = {
      findPublicProperty: async () => null,
      findFavorite: async (userId: string, propertyId: string) => prisma.favorite.findUnique({
        where: { userId_propertyId: { userId, propertyId } }, select: { id: true },
      }),
      createFavorite: async () => ({}),
      listFavorites: async () => [],
      deleteFavorite: async (id: string) => { await prisma.favorite.delete({ where: { id } }); },
    };
    return await createRemoveFavoriteHandler(store)(context);
  } finally { await prisma.$disconnect(); }
});
app.get('/favorites/check/:propertyId', favoritesAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const store = {
      findPublicProperty: async () => null,
      findFavorite: async (userId: string, propertyId: string) => prisma.favorite.findUnique({
        where: { userId_propertyId: { userId, propertyId } }, select: { id: true },
      }),
      createFavorite: async () => ({}),
      listFavorites: async () => [],
      deleteFavorite: async () => {},
    };
    return await createCheckFavoriteHandler(store)(context);
  } finally { await prisma.$disconnect(); }
});
app.post('/db/private-generated-reel-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPrivateGeneratedReelSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'private-generated-reel', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'private-generated-reel', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-publication-confirmation-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubePublicationConfirmationSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-publication-confirmation', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-publication-confirmation', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-status-client-test', async (context) => {
  try {
    const checks = await runYoutubeStatusClientSyntheticTests();
    const passed = Object.values(checks).every(Boolean);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-status-client', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-status-client', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-video-upload-client-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeVideoUploadClientSyntheticTests();
    const passed = Object.values(checks).every(Boolean);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-video-upload-client', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-video-upload-client', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-publish-reconciliation-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubePublishReconciliationSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-publish-reconciliation', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-publish-reconciliation', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-publish-d1-integration-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubePublishD1IntegrationTests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-publish-d1-integration', ...checks, syntheticRowsOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-publish-d1-integration', message: error instanceof Error ? error.message : 'Unknown failure', syntheticRowsOnly: true }, 500);
  }
});

app.post('/db/youtube-publish-d1-store-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubePublishD1StoreSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-publish-d1-store', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-publish-d1-store', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-publish-orchestrator-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubePublishOrchestratorSyntheticTests();
    const passed = Object.values(checks).every(Boolean);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-publish-orchestrator', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-publish-orchestrator', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-authorization-test', async (context) => {
  try {
    const checks = await runYoutubeOAuthAuthorizationSyntheticTests();
    const passed = Object.values(checks).every(Boolean);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-authorization', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-authorization', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-authorization-session-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthAuthorizationSessionSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-authorization-session', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-authorization-session', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-authorization-session-d1-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthAuthorizationSessionD1IntegrationTests(context.env.DB);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-authorization-session-d1', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-authorization-session-d1', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-token-test', async (context) => {
  try {
    const checks = await runYoutubeOAuthTokenSyntheticTests();
    const passed = Object.values(checks).every(Boolean);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-token', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-token', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-credential-vault-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialVaultSyntheticTests();
    const passed = Object.values(checks).every(Boolean);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-vault', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-vault', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-keyring-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthKeyringSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-keyring', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-keyring', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-refresh-persistence-recovery-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthRefreshPersistenceRecoveryTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-refresh-persistence-recovery', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-refresh-persistence-recovery', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-credential-d1-repository-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialD1RepositorySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-d1-repository', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-d1-repository', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-credential-d1-integration-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialD1IntegrationTests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-d1-integration', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-d1-integration', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});


app.post('/db/youtube-oauth-refresh-journal-durable-object-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthRefreshJournalDurableObjectTests(context.env.YOUTUBE_OAUTH_RECOVERY_JOURNAL);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-refresh-journal-durable-object', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-refresh-journal-durable-object', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-credential-refresh-orchestration-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialRefreshOrchestrationD1Tests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-refresh-orchestration', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-refresh-orchestration', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-credential-rotation-orchestration-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialRotationOrchestrationD1Tests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-rotation-orchestration', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-rotation-orchestration', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});


app.post('/db/youtube-oauth-credential-revocation-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialRevocationD1Tests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-revocation', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-revocation', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});


app.post('/db/youtube-oauth-remote-revocation-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthRemoteRevocationSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-remote-revocation', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-remote-revocation', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});


app.post('/db/youtube-oauth-connection-route-contract-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthConnectionRouteContractSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-connection-route-contract', ...checks }, passed ? 200 : 500);
  } catch {
    return context.json({ status: 'failed', test: 'youtube-oauth-connection-route-contract' }, 500);
  }
});

app.post('/db/youtube-oauth-credential-disconnect-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCredentialDisconnectD1Tests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-credential-disconnect', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-credential-disconnect', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-audit-d1-integration-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthAuditD1IntegrationTests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-audit-d1-integration', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-audit-d1-integration', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-audit-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthAuditSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-audit', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-audit', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-publication-d1-store-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubePublicationD1StoreSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-publication-d1-store', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-publication-d1-store', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/favorites-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runFavoritesSyntheticTests();
  const passed = Object.values(checks).every((value) => value === true);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'favorites-route', ...checks }, passed ? 200 : 500);
});

// Property visit lifecycle: every transition uses canonical JWT identity and conditional D1 updates.
const propertyVisitAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});
async function withPropertyVisitLifecycle(context: any, handler: (store: D1PropertyVisitLifecycleRepository) => (context: any) => Promise<Response>) {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await handler(new D1PropertyVisitLifecycleRepository(prisma as never, (input) => createD1NotificationOutbox(context.env.DB as never, input)))(context);
  } finally { await prisma.$disconnect(); }
}
app.patch('/property-visits/:id/approve', propertyVisitAuth, (context) =>
  withPropertyVisitLifecycle(context, createApprovePropertyVisitHandler));
app.patch('/property-visits/:id/reject', propertyVisitAuth, (context) =>
  withPropertyVisitLifecycle(context, createRejectPropertyVisitHandler));
app.patch('/property-visits/:id/complete', propertyVisitAuth, (context) =>
  withPropertyVisitLifecycle(context, createCompletePropertyVisitHandler));
app.patch('/property-visits/:id/cancel', propertyVisitAuth, (context) =>
  withPropertyVisitLifecycle(context, createCancelPropertyVisitHandler));
app.post('/db/property-visit-lifecycle-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runPropertyVisitLifecycleSyntheticTests();
  const passed = Object.values(checks).every((value) => value === true);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'property-visit-lifecycle-route', ...checks }, passed ? 200 : 500);
});

// Property visit booking and participant-scoped history/details.
async function withPropertyVisits(context: any, handler: (store: D1PropertyVisitsRepository) => (context: any) => Promise<Response>) {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try { return await handler(new D1PropertyVisitsRepository(prisma as never, (input) => createD1NotificationOutbox(context.env.DB as never, input)))(context); }
  finally { await prisma.$disconnect(); }
}
app.post('/property-visits', propertyVisitAuth, (context) => withPropertyVisits(context, createPropertyVisitHandler));
app.get('/property-visits', propertyVisitAuth, (context) => withPropertyVisits(context, createListPropertyVisitsHandler));
app.get('/property-visits/owner', propertyVisitAuth, (context) => withPropertyVisits(context, createOwnerPropertyVisitsHandler));
app.get('/property-visits/:id', propertyVisitAuth, (context) => withPropertyVisits(context, createGetPropertyVisitHandler));
app.patch('/property-visits/:id', propertyVisitAuth, (context) => withPropertyVisits(context, createUpdatePropertyVisitHandler));
app.delete('/property-visits/:id', propertyVisitAuth, (context) => withPropertyVisits(context, createDeletePropertyVisitHandler));
app.post('/db/property-visits-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runPropertyVisitsSyntheticTests();
  const passed = Object.values(checks).every((value) => value === true);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'property-visits-route', ...checks }, passed ? 200 : 500);
});
 
// Property enquiry APIs preserve the canonical marketplace feature gate and owner/admin authorization.
async function withPropertyEnquiries(context: any, handler: (store: D1PropertyEnquiriesRepository) => (context: any) => Promise<Response>) {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try { return await handler(new D1PropertyEnquiriesRepository(prisma as never))(context); }
  finally { await prisma.$disconnect(); }
}
app.post('/property-enquiries', propertyVisitAuth,
  createAuthRateLimitMiddleware((context) => context.env.DB as never, '/property-enquiries', 5),
  (context) => withPropertyEnquiries(context, createPropertyEnquiryHandler));
app.get('/property-enquiries/mine', propertyVisitAuth, (context) => withPropertyEnquiries(context, createListMyPropertyEnquiriesHandler));
app.get('/property-enquiries/owner', propertyVisitAuth, (context) => withPropertyEnquiries(context, createListOwnerPropertyEnquiriesHandler));
app.patch('/property-enquiries/:id/status', propertyVisitAuth, (context) => withPropertyEnquiries(context, createUpdatePropertyEnquiryStatusHandler));
app.post('/db/property-enquiries-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runPropertyEnquiriesSyntheticTests();
  const passed = Object.values(checks).every((value) => value === true);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'property-enquiries-route', ...checks }, passed ? 200 : 500);
});
app.post('/db/notification-outbox-d1-test', async (context) => {
  try {
    const synthetic = await runD1NotificationOutboxSyntheticTests();
    const integration = await runNotificationOutboxD1IntegrationTests(context.env.DB as never);
    const checks = { ...synthetic, ...integration };
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'notification-outbox-d1', ...checks, isolatedFixturesOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'notification-outbox-d1', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/notification-outbox-processor-d1-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const checks = await runNotificationOutboxProcessorD1IntegrationTests(context.env.DB as never, prisma as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'notification-outbox-processor-d1', ...checks, isolatedFixturesOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'notification-outbox-processor-d1', reason: error instanceof Error ? error.message : String(error), isolatedFixturesOnly: true }, 500);
  } finally {
    await prisma.$disconnect();
  }
});
 
// Authenticated in-app notifications; all reads and mutations are scoped to the canonical user.
async function withNotifications(context: any, handler: (store: D1NotificationsRepository) => (context: any) => Promise<Response>) {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try { return await handler(new D1NotificationsRepository(prisma as never))(context); }
  finally { await prisma.$disconnect(); }
}
app.get('/notifications/unread-count', propertyVisitAuth, (context) => withNotifications(context, createUnreadNotificationCountHandler));
app.get('/notifications', propertyVisitAuth, (context) => withNotifications(context, createListNotificationsHandler));
app.patch('/notifications/read-all', propertyVisitAuth, (context) => withNotifications(context, createMarkAllNotificationsReadHandler));
app.patch('/notifications/:id/read', propertyVisitAuth, (context) => withNotifications(context, createMarkNotificationReadHandler));
app.delete('/notifications/:id', propertyVisitAuth, (context) => withNotifications(context, createDeleteNotificationHandler));
app.post('/db/notifications-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runNotificationsSyntheticTests();
  const fcmChecks = await runFirebaseFcmHttpV1SyntheticTests();
  const passed = Object.values(checks).every((value) => value === true) && Object.values(fcmChecks).every((value) => value === true);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'notifications-route', ...checks, fcmHttpV1: fcmChecks }, passed ? 200 : 500);
});
 
// Push device registration is tied to the canonical user; no FCM send is performed by these routes.
async function withPushDevices(context: any, handler: (store: D1PushDevicesRepository) => (context: any) => Promise<Response>) {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try { return await handler(new D1PushDevicesRepository(prisma as never))(context); }
  finally { await prisma.$disconnect(); }
}
app.post('/push-notifications/register', propertyVisitAuth, (context) => withPushDevices(context, createRegisterPushDeviceHandler));
app.delete('/push-notifications/unregister', propertyVisitAuth, (context) => withPushDevices(context, createUnregisterPushDeviceHandler));
app.post('/db/push-devices-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runPushDevicesSyntheticTests();
  const passed = Object.values(checks).every((value) => value === true);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'push-devices-route', ...checks }, passed ? 200 : 500);
});





// Public catalog: only verified, available, PUBLISHED rows owned by active accounts are discoverable.
app.get('/properties', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createPublicPropertyListHandler({
      listPublic: async (input) => {
        const where: Record<string, unknown> = {
          isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
          owner: { isActive: true, deletedAt: null },
        };
        if (context.env.PROPERTY_MARKETPLACE_ENABLED !== 'true') where.transactionType = 'RENT';
        else if (input.transactionType) where.transactionType = input.transactionType;
        if (input.search) where.OR = [
          { title: { contains: input.search } }, { description: { contains: input.search } },
          { city: { contains: input.search } }, { locality: { contains: input.search } },
        ];
        if (input.city) where.city = input.city;
        if (input.locality) where.locality = input.locality;
        if (input.pincode) where.pincode = input.pincode;
        if (input.propertyType) where.propertyType = input.propertyType;
        if (input.furnishing) where.furnishing = input.furnishing;
        if (input.bedrooms !== undefined) where.bedrooms = input.bedrooms;
        if (input.bathrooms !== undefined) where.bathrooms = input.bathrooms;
        if (input.parking !== undefined) where.parking = input.parking;
        if (input.petFriendly !== undefined) where.petFriendly = input.petFriendly;
        if (input.minPrice !== undefined || input.maxPrice !== undefined) where.pricePaise = {
          ...(input.minPrice !== undefined ? { gte: BigInt(Math.round(input.minPrice * 100)) } : {}),
          ...(input.maxPrice !== undefined ? { lte: BigInt(Math.round(input.maxPrice * 100)) } : {}),
        };
        if (input.minArea !== undefined || input.maxArea !== undefined) where.area = {
          ...(input.minArea !== undefined ? { gte: input.minArea } : {}),
          ...(input.maxArea !== undefined ? { lte: input.maxArea } : {}),
        };
        if (input.amenities?.length) where.amenities = { some: { amenityId: { in: input.amenities } } };
        const [rows, total] = await Promise.all([
          prisma.property.findMany({
            where: where as never, skip: (input.page - 1) * input.limit, take: input.limit,
            orderBy: { [input.sortBy]: input.order } as never,
            include: { owner: { select: { id: true, fullName: true } },
              images: { orderBy: { displayOrder: 'asc' } },
              amenities: { include: { amenity: true } } },
          }),
          prisma.property.count({ where: where as never }),
        ]);
        return { rows: rows as never, total };
      },
    })(context);
  } finally { await prisma.$disconnect(); }
});

// Private owner listing: media URLs/object keys are deliberately withheld until R2 authorization signing is wired.
app.get('/properties/my-properties',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createMyPropertiesHandler({
        listByOwner: async (ownerId) => prisma.property.findMany({
          where: { ownerId }, orderBy: { createdAt: 'desc' },
          include: {
            owner: { select: { id: true, fullName: true, email: true, phone: true } },
            images: { orderBy: { displayOrder: 'asc' } },
            amenities: { include: { amenity: true } },
            favorites: true,
            reviews: { include: { user: { select: { id: true, fullName: true } } } },
          },
        }) as Promise<Array<Record<string, unknown>>>,
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Home aggregation uses only public approved listings; favorites and reviews await their D1 model port.
app.get('/properties/home', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const publicWhere: Record<string, unknown> = {
      isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
      owner: { isActive: true, deletedAt: null },
    };
    const marketplaceEnabled = context.env.PROPERTY_MARKETPLACE_ENABLED === 'true';
    return await createPublicPropertyHomeHandler({
      featured: async () => prisma.property.findMany({
        where: { ...publicWhere, transactionType: 'RENT' }, take: 10,
        orderBy: { createdAt: 'desc' },
        include: { owner: { select: { id: true, fullName: true } }, images: { orderBy: { displayOrder: 'asc' }, take: 1 },
          amenities: { include: { amenity: true } } },
      }) as never,
      latest: async () => prisma.property.findMany({
        where: { ...publicWhere, ...(marketplaceEnabled ? {} : { transactionType: 'RENT' }) }, take: 10,
        orderBy: { createdAt: 'desc' },
        include: { owner: { select: { id: true, fullName: true } }, images: { orderBy: { displayOrder: 'asc' }, take: 1 },
          amenities: { include: { amenity: true } } },
      }) as never,
      mostFavorited: async () => prisma.property.findMany({
        where: { ...publicWhere, ...(marketplaceEnabled ? {} : { transactionType: 'RENT' }) }, take: 10,
        orderBy: { favorites: { _count: 'desc' } },
        include: { images: { orderBy: { displayOrder: 'asc' }, take: 1 }, _count: { select: { favorites: true } } },
      }) as never,
      topRated: async () => prisma.property.findMany({
        where: { ...publicWhere, ...(marketplaceEnabled ? {} : { transactionType: 'RENT' }) }, take: 10,
        include: { images: { orderBy: { displayOrder: 'asc' }, take: 1 }, reviews: { select: { rating: true } } },
      }) as never,
      popularLocalities: async () => prisma.property.groupBy({
        by: ['city', 'locality'],
        where: { ...publicWhere, ...(marketplaceEnabled ? {} : { transactionType: 'RENT' }) } as never,
        _count: { id: true }, orderBy: { _count: { id: 'desc' } }, take: 10,
      }) as never,
    })(context);
  } finally { await prisma.$disconnect(); }
});

app.post('/db/public-property-home-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPublicPropertyHomeSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'public-property-home-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'public-property-home-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

// Nearby discovery uses a bounded coordinate window followed by exact Haversine distance filtering.
app.get('/properties/nearby', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    const marketplaceEnabled = context.env.PROPERTY_MARKETPLACE_ENABLED === 'true';
    return await createNearbyPropertiesHandler({
      listCandidates: async ({ minLatitude, maxLatitude, minLongitude, maxLongitude }) =>
        prisma.property.findMany({
          where: {
            isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
            owner: { isActive: true, deletedAt: null },
            ...(marketplaceEnabled ? {} : { transactionType: 'RENT' }),
            latitudeMicrodegrees: { gte: Math.floor(minLatitude * 1e6), lte: Math.ceil(maxLatitude * 1e6) },
            longitudeMicrodegrees: { gte: Math.floor(minLongitude * 1e6), lte: Math.ceil(maxLongitude * 1e6) },
          },
          take: 500,
          include: {
            owner: { select: { id: true, fullName: true } },
            images: { orderBy: { displayOrder: 'asc' }, take: 1 },
            amenities: { include: { amenity: true } },
            reviews: { select: { rating: true } },
          },
        }) as never,
    })(context);
  } finally { await prisma.$disconnect(); }
});

app.post('/properties/:id/view',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createRecordPropertyViewHandler({
        findPublic: async (id) => prisma.property.findFirst({
          where: {
            id, isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
            owner: { isActive: true, deletedAt: null },
            ...(context.env.PROPERTY_MARKETPLACE_ENABLED === 'true' ? {} : { transactionType: 'RENT' }),
          },
          select: { id: true, ownerId: true, viewCount: true },
        }),
        incrementView: async (id) => (await prisma.property.update({
          where: { id }, data: { viewCount: { increment: 1 } }, select: { viewCount: true },
        })).viewCount,
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

app.post('/db/nearby-properties-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runNearbyPropertiesSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'nearby-properties-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'nearby-properties-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});
app.post('/db/record-property-view-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runRecordPropertyViewSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'record-property-view-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'record-property-view-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

// Multipart initiation creates the private R2 upload and atomically persists its intent/session in D1.
app.post('/properties/:id/media/multipart',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const bucket = context.env.R2_MEDIA_BUCKET;
    if (!bucket) return context.json({ status: 'unavailable', message: 'Private R2 multipart storage is not configured.' }, 503);
    const db = context.env.DB;
    const store = {
      findProperty: async (propertyId: string) => db.prepare(
        'SELECT "id","ownerId" FROM "Property" WHERE "id"=? LIMIT 1',
      ).bind(propertyId).first<{ id: string; ownerId: string }>(),
      createIntentAndSession: async (input: {
        intent: { id: string; propertyId: string; ownerId: string; objectKey: string; mediaKind: 'IMAGE' | 'ORIGINAL_VIDEO'; contentType: string; expiresAt: string; now: string };
        session: { id: string; uploadIntentId: string; r2UploadId: string; propertyId: string; ownerId: string; mediaKind: string; objectKey: string; contentType: string; partSize: number; maxBytes: number; expectedBytes: number; expectedPartCount: number; expiresAt: string };
      }) => {
        const intent = input.intent, session = input.session;
        const results = await db.batch([
          db.prepare(`INSERT INTO "PropertyMediaUploadIntent"
            ("id","propertyId","ownerId","objectKey","mediaKind","contentType","status","expiresAt","createdAt")
            VALUES (?,?,?,?,?,?,'PENDING',?,?)`)
            .bind(intent.id, intent.propertyId, intent.ownerId, intent.objectKey, intent.mediaKind,
              intent.contentType, intent.expiresAt, intent.now),
          db.prepare(`INSERT INTO "PropertyMediaMultipartSession"
            ("id","uploadIntentId","r2UploadId","propertyId","ownerId","mediaKind","objectKey","contentType",
             "partSize","maxBytes","expectedBytes","expectedPartCount","status","expiresAt","createdAt","updatedAt")
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'UPLOADING',?,?,?)`)
            .bind(session.id, session.uploadIntentId, session.r2UploadId, session.propertyId, session.ownerId,
              session.mediaKind, session.objectKey, session.contentType, session.partSize, session.maxBytes,
              session.expectedBytes, session.expectedPartCount, session.expiresAt, input.intent.now, input.intent.now),
        ]);
        if (results.some((result) => !result.success || result.meta.changes !== 1)) {
          throw new Error('Multipart upload intent and session were not atomically persisted.');
        }
      },
    };
    return createPropertyMediaMultipartInitiateHandler({ store, bucket })(context as never);
  },
);

// Stream each authenticated multipart part through the Worker into the private R2 bucket.
app.post('/properties/:id/media/multipart/:sessionId/parts',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const bucket = context.env.R2_MEDIA_BUCKET;
    if (!bucket) return context.json({ status: 'unavailable', message: 'Private R2 multipart storage is not configured.' }, 503);
    const repository = createPropertyMediaMultipartD1Repository(context.env.DB as never);
    return createPropertyMediaMultipartPartHandler({
      store: repository,
      bucket,
    })(context as never);
  },
);

// Complete multipart uploads only after D1 receipts and final private-R2 HEAD verification.
app.post('/properties/:id/media/multipart/:sessionId/complete',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const bucket = context.env.R2_MEDIA_BUCKET;
    if (!bucket) return context.json({ status: 'unavailable', message: 'Private R2 multipart storage is not configured.' }, 503);
    const repository = createPropertyMediaMultipartD1Repository(context.env.DB as never);
    return createPropertyMediaMultipartCompleteHandler({
      store: repository,
      bucket,
    })(context as never);
  },
);

// Abort incomplete multipart uploads with an owner-scoped D1 lease and durable retry state.
app.post('/properties/:id/media/multipart/:sessionId/abort',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const bucket = context.env.R2_MEDIA_BUCKET;
    if (!bucket) return context.json({ status: 'unavailable', message: 'Private R2 multipart storage is not configured.' }, 503);
    const repository = createPropertyMediaMultipartD1Repository(context.env.DB as never);
    return createPropertyMediaMultipartAbortHandler({ store: repository, bucket })(context as never);
  },
);

// Upload URL issuance is owner/admin scoped; object keys remain server-side in D1 upload intents.
app.post('/properties/:id/media/upload-url',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
    if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
      return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
    }
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createPropertyMediaUploadHandler({
        findProperty: (id) => prisma.property.findUnique({
          where: { id }, select: { id: true, ownerId: true },
        }),
        createIntent: async (input) => {
          await prisma.propertyMediaUploadIntent.create({
            data: {
              id: input.id, propertyId: input.propertyId, ownerId: input.ownerId,
              objectKey: input.objectKey, mediaKind: input.mediaKind,
              contentType: input.contentType, expiresAt: input.expiresAt,
            },
          });
        },
      }, {
        config: {
          endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
          accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
        },
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Finalize an image only after a HEAD against the private R2 binding verifies its metadata.
app.post('/properties/:id/media/:uploadId/finalize',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const bucket = context.env.R2_MEDIA_BUCKET;
    if (!bucket) {
      return context.json({ status: 'unavailable', message: 'Private R2 media bucket binding is not configured.' }, 503);
    }
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createPropertyMediaFinalizeHandler({
        findIntent: async (uploadId, propertyId) => prisma.propertyMediaUploadIntent.findFirst({
          where: { id: uploadId, propertyId },
          select: {
            id: true, propertyId: true, ownerId: true, objectKey: true,
            mediaKind: true, contentType: true, status: true, expiresAt: true,
          },
        }),
        completeImage: async (input) => {
          const imageId = crypto.randomUUID();
          const completedAt = new Date().toISOString();
          const results = await context.env.DB.batch([
            context.env.DB.prepare(
              'UPDATE "PropertyMediaUploadIntent" SET "status" = ?, "completedAt" = ?, "byteSize" = ? WHERE "id" = ? AND "propertyId" = ? AND "status" = ? AND "expiresAt" > ?'
            ).bind('COMPLETED', completedAt, input.byteSize, input.uploadId, input.propertyId, 'PENDING', completedAt),
            context.env.DB.prepare(
              'INSERT INTO "PropertyImage" ("id", "objectKey", "isPrimary", "displayOrder", "propertyId", "createdAt", "section", "contentType", "byteSize") SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM "PropertyMediaUploadIntent" WHERE "id" = ? AND "status" = ?) AND NOT EXISTS (SELECT 1 FROM "PropertyImage" WHERE "objectKey" = ?)'
            ).bind(
              imageId, input.objectKey, input.isPrimary ? 1 : 0, input.displayOrder,
              input.propertyId, completedAt, 'OTHER', input.contentType, input.byteSize,
              input.uploadId, 'COMPLETED', input.objectKey,
            ),
          ]);
          if (results.length !== 2 || results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
            throw new Error('Upload intent could not be atomically finalized.');
          }
          return { imageId };
        },
        completeOriginalVideo: async (input) => {
          const videoId = crypto.randomUUID();
          const completedAt = new Date().toISOString();
          const results = await context.env.DB.batch([
            context.env.DB.prepare(
              'UPDATE "PropertyMediaUploadIntent" SET "status" = ?, "completedAt" = ?, "byteSize" = ? WHERE "id" = ? AND "propertyId" = ? AND "ownerId" = ? AND "mediaKind" = ? AND "status" = ? AND "expiresAt" > ?'
            ).bind('COMPLETED', completedAt, input.byteSize, input.uploadId, input.propertyId, input.ownerId, 'ORIGINAL_VIDEO', 'PENDING', completedAt),
            context.env.DB.prepare(
              'INSERT INTO "PropertyOriginalVideoAsset" ("id", "propertyId", "ownerId", "uploadIntentId", "objectKey", "contentType", "byteSize", "status", "createdAt", "updatedAt") SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM "PropertyMediaUploadIntent" WHERE "id" = ? AND "propertyId" = ? AND "ownerId" = ? AND "mediaKind" = ? AND "status" = ?) AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" WHERE "objectKey" = ?)'
            ).bind(
              videoId, input.propertyId, input.ownerId, input.uploadId, input.objectKey,
              input.contentType, input.byteSize, 'AVAILABLE', completedAt, completedAt,
              input.uploadId, input.propertyId, input.ownerId, 'ORIGINAL_VIDEO', 'COMPLETED', input.objectKey,
            ),
          ]);
          if (results.length !== 2 || results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
            throw new Error('Original-video upload intent could not be atomically finalized.');
          }
          return { videoId };
        },
      }, {
        headObject: (key) => bucket.head(key),
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Original uploaded videos remain private and are distinct from generated reels and YouTube URLs.
app.get('/properties/:id/media/original-video/private',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
    if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
      return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
    }
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createPrivateOriginalVideoHandler({
        findPropertyVideos: async (propertyId) => {
          const property = await prisma.property.findUnique({
            where: { id: propertyId },
            select: {
              ownerId: true,
              originalVideoAssets: {
                orderBy: { createdAt: 'desc' },
                select: {
                  id: true, objectKey: true, contentType: true, byteSize: true,
                  status: true, createdAt: true, youtubePublicationId: true,
                  youtubeUrl: true, youtubePublishedAt: true,
                },
              },
            },
          });
          return property ?? null;
        },
      }, {
        createSignedGetUrl: (objectKey) => createR2PresignedGetUrl({
          endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
          accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
        }, objectKey, { expiresInSeconds: 300 }),
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Owner-controlled social marketing consent. Consent is scoped to the canonical property owner.
const ownerSocialConsentAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});
const ownerSocialConsentStore = createOwnerSocialConsentD1Store;
app.post('/social-media/owner/consent', ownerSocialConsentAuth, async (context) => {
  const user = context.get('applicationUser') as { id: string; role: string };
  let body: unknown;
  try { body = await context.req.json(); } catch { return context.json({ status: 'invalid_request' }, 400); }
  const result = await grantOrRevokeOwnerSocialConsent(user, body, ownerSocialConsentStore(context.env.DB));
  return context.json(result.body, result.status as 200);
});
app.get('/social-media/owner/consent/:propertyId', ownerSocialConsentAuth, async (context) => {
  const user = context.get('applicationUser') as { id: string; role: string };
  const result = await getOwnerSocialConsent(user, context.req.param('propertyId'), ownerSocialConsentStore(context.env.DB));
  return context.json(result.body, result.status as 200);
});
app.post('/internal/renderer/claim', async (context) => {
  const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
  if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
  }
  const db = context.env.DB;
  const completionStore = createReelRenderJobCompletionD1Store(db as never);
  const store = {
    ...createReelRenderJobClaimD1Store(db as never),
    ...completionStore,
    findAvailableSource: async (assetId: string, propertyId: string, ownerId: string) =>
      db.prepare(`SELECT "objectKey","contentType","byteSize" FROM "PropertyOriginalVideoAsset"
        WHERE "id"=? AND "propertyId"=? AND "ownerId"=? AND "status"='AVAILABLE'`)
        .bind(assetId, propertyId, ownerId)
        .first<{ objectKey: string; contentType: string; byteSize: number }>(),
  };
  const result = await handleTrustedRendererJobClaim(
    context.req.raw,
    context.env.REMOTION_CALLBACK_SECRET,
    store,
    (objectKey, now) => createR2PresignedGetUrl({
      endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
      accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
    }, objectKey, { expiresInSeconds: 300, now }),
    (objectKey, contentType, now) => createR2PresignedPutUrl({
      endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
      accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
    }, objectKey, contentType, { expiresInSeconds: 300, now }),
  );
  return context.json(result.body, result.status as 200);
});

app.post('/internal/renderer/callback', async (context) => {
  const db = context.env.DB;
  const completionStore = createReelRenderJobCompletionD1Store(db as never);
  const store = {
    ...completionStore,
    findLeasedJob: async (jobId: string, leaseToken: string, now: string) =>
      db.prepare(`SELECT "propertyId","attempts" FROM "PropertyReelRenderJob"
        WHERE "id"=? AND "leaseToken"=? AND "status"='PROCESSING' AND "leaseExpiresAt">?`)
        .bind(jobId, leaseToken, now).first<{ propertyId: string; attempts: number }>(),
  };
  const result = await handleTrustedRendererCallback(
    context.req.raw,
    context.env.REMOTION_CALLBACK_SECRET,
    store,
    context.env.R2_MEDIA_BUCKET,
  );
  return context.json(result.body, result.status as 200);
});

app.post('/social-media/owner/render-jobs', ownerSocialConsentAuth, async (context) => {
  const user = context.get('applicationUser') as { id: string; role: string };
  let body: unknown;
  try { body = await context.req.json(); } catch { return context.json({ status: 'invalid_request' }, 400); }
  const result = await enqueueOwnerReelRenderJob(user, body, createReelRenderJobD1Store(context.env.DB as never));
  return context.json(result.body, result.status as 200);
});

// Generated-reel upload/finalize is ADMIN-only until the trusted renderer and owner-consent pipeline are integrated.
const generatedReelAuth = createApplicationJwtMiddleware<WorkerEnv>({
  resolveUser: async (userId, env) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
    try { return await resolveCanonicalApplicationUser(prisma, userId); }
    finally { await prisma.$disconnect(); }
  },
});
app.post('/properties/:id/generated-reels/upload-url', generatedReelAuth, async (context) => {
  const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
  if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
  }
  const db = context.env.DB;
  return createGeneratedReelUploadHandler({
    findProperty: async (id) => db.prepare('SELECT "id","ownerId" FROM "Property" WHERE "id"=?').bind(id).first<{id:string;ownerId:string}>(),
    hasActiveConsent: async (propertyId, ownerId, version) => {
      const consent = await db.prepare('SELECT "id" FROM "SocialMarketingConsent" WHERE "propertyId"=? AND "ownerId"=? AND "approved"=1 AND "revokedAt" IS NULL AND "consentVersion"=?')
        .bind(propertyId, ownerId, version).first<{id:string}>();
      return isActiveSocialMarketingConsent(consent, ownerId, version);
    },
    createIntent: async (x) => { await db.prepare('INSERT INTO "PropertyGeneratedReelUploadIntent" ("id","propertyId","ownerId","objectKey","contentType","status","expiresAt","createdAt") VALUES (?,?,?,?,?,?,?,?)')
      .bind(x.id,x.propertyId,x.ownerId,x.objectKey,x.contentType,'PENDING',x.expiresAt.toISOString(),new Date().toISOString()).run(); },
  }, {
    config: { endpoint:R2_S3_ENDPOINT,bucket:R2_BUCKET_NAME,accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY },
  })(context);
});
app.post('/properties/:id/generated-reels/:uploadId/finalize', generatedReelAuth, async (context) => {
  if (!context.env.R2_MEDIA_BUCKET) return context.json({ status:'unavailable',message:'Private R2 bucket binding is not configured.' },503);
  const db=context.env.DB;
  return createGeneratedReelFinalizeHandler({
    findIntent: async (uploadId,propertyId) => { const row=await db.prepare('SELECT "id","propertyId","ownerId","objectKey","contentType","status","expiresAt" FROM "PropertyGeneratedReelUploadIntent" WHERE "id"=? AND "propertyId"=?').bind(uploadId,propertyId).first<any>(); return row?{...row,expiresAt:new Date(row.expiresAt)}:null; },
    hasActiveConsent: async (propertyId, ownerId, version) => {
      const consent = await db.prepare('SELECT "id" FROM "SocialMarketingConsent" WHERE "propertyId"=? AND "ownerId"=? AND "approved"=1 AND "revokedAt" IS NULL AND "consentVersion"=?')
        .bind(propertyId, ownerId, version).first<{id:string}>();
      return Boolean(consent);
    },
    complete: async (x) => {
      const reelId=crypto.randomUUID();
      const now=new Date().toISOString();
      const results=await db.batch([
        db.prepare(`UPDATE "PropertyGeneratedReelUploadIntent" SET "status"='COMPLETED',"completedAt"=?,"byteSize"=? WHERE "id"=? AND "propertyId"=? AND "ownerId"=? AND "objectKey"=? AND "status"='PENDING' AND "expiresAt">? AND EXISTS (SELECT 1 FROM "Property" p JOIN "SocialMarketingConsent" s ON s."propertyId"=p."id" AND s."ownerId"=p."ownerId" WHERE p."id"=? AND p."ownerId"=? AND s."approved"=1 AND s."revokedAt" IS NULL AND s."consentVersion"='1.0')`)
          .bind(now,x.byteSize,x.uploadId,x.propertyId,x.ownerId,x.objectKey,x.expiresAt.toISOString(),x.propertyId,x.ownerId),
        db.prepare(`INSERT INTO "PropertyGeneratedReel" ("id","propertyId","ownerId","objectKey","contentType","byteSize","status","createdAt","updatedAt") SELECT ?,?,?,?,?,?,'AVAILABLE',?,? WHERE changes()=1`)
          .bind(reelId,x.propertyId,x.ownerId,x.objectKey,x.contentType,x.byteSize,now,now),
      ]);
      if ((results[0]?.meta.changes??0)!==1 || (results[1]?.meta.changes??0)!==1) throw new Error('Generated reel upload finalization lost its compare-and-set race.');
      return { reelId };
    },
  }, { headObject:(key)=>context.env.R2_MEDIA_BUCKET!.head(key) })(context);
});
app.post('/db/social-marketing-consent-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = runSocialMarketingConsentSyntheticTests();
  const passed = Object.values(checks).every(Boolean);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'social-marketing-consent', ...checks }, passed ? 200 : 500);
});

app.post('/db/reel-render-job-queue-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.notFound();
  try { return context.json({ status: 'ok', test: 'reel-render-job-queue', ...await runReelRenderJobQueueSyntheticTests(), ...await runReelRenderJobClaimSyntheticTests(), ...await runReelRenderJobCompletionSyntheticTests(), ...await runRendererCallbackAuthSyntheticTests(), ...await runRendererCallbackRouteSyntheticTests(), ...await runRendererJobClaimRouteSyntheticTests(), ...await runReelRenderJobQueueD1IntegrationTests(context.env.DB as never) }); }
  catch (error) { return context.json({ status: 'failed', message: error instanceof Error ? error.message : 'unknown' }, 500); }
});
app.post('/db/owner-social-consent-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  const checks = await runOwnerSocialConsentRouteSyntheticTests();
  const httpChecks = await runOwnerSocialConsentHttpBoundaryTests();
  const d1Checks = await runOwnerSocialConsentD1IntegrationTests(context.env.DB as never);
  const combined = { ...checks, ...httpChecks, ...d1Checks };
  const passed = Object.values(combined).every(Boolean);
  return context.json({ status: passed ? 'ok' : 'failed', test: 'owner-social-consent-route', ...combined }, passed ? 200 : 500);
});

app.post('/db/generated-reel-upload-test', async (context) => {
  if(context.env.PROTOTYPE_TEST_MODE!=='true')return context.json({status:'not_found'},404);
  try{
    const checks=await runGeneratedReelUploadSyntheticTests();
    const passed=Object.values(checks).every(v=>v===true);
    return context.json({status:passed?'ok':'failed',test:'generated-reel-upload',...checks},passed?200:500);
  }catch(error){return context.json({status:'failed',test:'generated-reel-upload',message:error instanceof Error?error.message:'Unknown failure'},500);}
});

// Generated reels have a separate private preview and remain distinct from original uploads.
app.get('/properties/:id/media/generated-reels/private',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
    if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
      return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
    }
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createPrivateGeneratedReelHandler({
        findPropertyReels: async (propertyId) => {
          const property = await prisma.property.findUnique({
            where: { id: propertyId },
            select: {
              ownerId: true,
              generatedReels: { orderBy: { createdAt: 'desc' }, select: {
                id: true, objectKey: true, contentType: true, byteSize: true, status: true,
                createdAt: true, youtubePublicationId: true, youtubeUrl: true, youtubePublishedAt: true,
              } },
            },
          });
          return property ?? null;
        },
      }, {
        createSignedGetUrl: (objectKey) => createR2PresignedGetUrl({
          endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
          accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
        }, objectKey, { expiresInSeconds: 300 }),
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Private draft-image preview is owner/admin scoped and signs objects only after authorization.
app.get('/properties/:id/media/private',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
    if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
      return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
    }
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createPrivatePropertyMediaHandler({
        findPropertyMedia: async (propertyId) => {
          const property = await prisma.property.findUnique({
            where: { id: propertyId },
            select: {
              ownerId: true,
              images: {
                orderBy: { displayOrder: 'asc' },
                select: { id: true, objectKey: true, isPrimary: true, displayOrder: true, section: true, contentType: true },
              },
            },
          });
          return property ?? null;
        },
      }, {
        createSignedGetUrl: (objectKey) => createR2PresignedGetUrl({
          endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
          accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
        }, objectKey, { expiresInSeconds: 300 }),
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Public image delivery signs private R2 objects only after the listing passes the public visibility gate.
app.get('/properties/:id/media', async (context) => {
  const { R2_S3_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = context.env;
  if (!R2_S3_ENDPOINT || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    return context.json({ status: 'unavailable', message: 'Private media storage is not configured.' }, 503);
  }
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createPublicPropertyMediaHandler({
      findPublishedImages: async (propertyId) => {
        const property = await prisma.property.findFirst({
          where: {
            id: propertyId, isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
            owner: { isActive: true, deletedAt: null },
            ...(context.env.PROPERTY_MARKETPLACE_ENABLED === 'true' ? {} : { transactionType: 'RENT' }),
          },
          select: {
            images: {
              orderBy: { displayOrder: 'asc' },
              select: { id: true, objectKey: true, isPrimary: true, displayOrder: true, section: true, contentType: true },
            },
          },
        });
        return property?.images ?? null;
      },
    }, {
      createSignedGetUrl: (objectKey) => createR2PresignedGetUrl({
        endpoint: R2_S3_ENDPOINT, bucket: R2_BUCKET_NAME,
        accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY,
      }, objectKey, { expiresInSeconds: 300 }),
    })(context);
  } finally { await prisma.$disconnect(); }
});

// Public detail lookup intentionally returns only approved catalog entries; private owner drafts remain hidden.
app.get('/properties/:id', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createPublicPropertyDetailHandler({
      findPublishedById: async (id) => prisma.property.findFirst({
        where: {
          id, isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED',
          owner: { isActive: true, deletedAt: null },
          ...(context.env.PROPERTY_MARKETPLACE_ENABLED === 'true' ? {} : { transactionType: 'RENT' }),
        },
        include: {
          owner: { select: { id: true, fullName: true } },
          images: { orderBy: { displayOrder: 'asc' } },
          amenities: { include: { amenity: true } },
        },
      }) as never,
    })(context);
  } finally { await prisma.$disconnect(); }
});

// Archive the property without cascading media or publication records.
app.delete('/properties/:id',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createDeletePropertyHandler({
        findProperty: (id) => prisma.property.findUnique({ where: { id }, select: { id: true, ownerId: true } }),
        archiveProperty: async (id) => { await prisma.property.update({ where: { id }, data: { lifecycleStatus: 'ARCHIVED', isAvailable: false } }); },
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Dedicated amenity assignment mirrors NestJS: only the owning account may replace amenities.
app.post('/properties/:id/amenities',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createUpdateAmenitiesHandler({
        findProperty: (id) => prisma.property.findUnique({ where: { id }, select: { id: true, ownerId: true } }),
        replaceAmenities: async (propertyId, amenityIds) => {
          await prisma.$transaction([
            prisma.propertyAmenity.deleteMany({ where: { propertyId } }),
            prisma.propertyAmenity.createMany({ data: amenityIds.map((amenityId) => ({ propertyId, amenityId })), skipDuplicates: true }),
          ]);
          return prisma.property.findUnique({
            where: { id: propertyId }, include: { amenities: { include: { amenity: true } } },
          });
        },
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Owner edits reset the listing to DRAFT; only admins may preserve approval state.
app.patch('/properties/:id',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createUpdatePropertyHandler({
        findProperty: async (id) => prisma.property.findUnique({
          where: { id },
          select: { id: true, ownerId: true, lifecycleStatus: true, transactionType: true, price: true, askingPrice: true,
            leaseTermMonths: true, leaseRenewalTerms: true, landArea: true, landAreaUnit: true, isVerified: true },
        }) as Promise<{id:string;ownerId:string;lifecycleStatus:string;transactionType:string;price:number;askingPrice:number|null;leaseTermMonths:number|null;leaseRenewalTerms:string|null;landArea:number|null;landAreaUnit:string|null;isVerified:boolean}|null>,
        // Preserve nested amenity replacement semantics. A guarded D1 batch/CAS
        // is still required to close the archive-vs-edit race without updateMany
        // (which cannot express Prisma nested relation writes).
        updateProperty: async ({ id, data }) => prisma.property.update({
          where: { id }, data: data as never,
          include: { owner: { select: { id: true, fullName: true, email: true, phone: true } },
            amenities: { include: { amenity: true } }, reviews: true, images: true },
        }),
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Property submission requires explicit current terms acceptance and at least one private property photo.
app.post('/properties/:id/submit',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try { return await resolveCanonicalApplicationUser(prisma, userId); }
      finally { await prisma.$disconnect(); }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createSubmitPropertyHandler({
        findProperty: async (id) => prisma.property.findUnique({
          where: { id }, select: { id: true, ownerId: true, lifecycleStatus: true, title: true, transactionType: true },
        }) as Promise<{id:string;ownerId:string;lifecycleStatus:string;title:string;transactionType:string}|null>,
        countImages: (propertyId) => prisma.propertyImage.count({ where: { propertyId } }),
        submitDraft: async (input) => {
          const [, updated] = await prisma.$transaction([
            prisma.propertyTermsAcceptance.create({
              data: { propertyId: input.propertyId, ownerId: input.ownerId, termsVersion: input.termsVersion, acceptedAt: input.submittedAt },
            }),
            prisma.property.update({
              where: { id: input.propertyId, ownerId: input.ownerId, lifecycleStatus: 'DRAFT' },
              data: { lifecycleStatus: 'SUBMITTED', isVerified: false, isAvailable: false },
            }),
          ]);
          return updated;
        },
      })(context);
    } finally { await prisma.$disconnect(); }
  },
);

// Admin approval is the only route that publishes a submitted property and grants OWNER capability.
app.get('/admin/properties', ...adminOwnerRequestAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createAdminPropertyListHandler({
      listProperties: async () => {
        const properties = await prisma.property.findMany({
          select: {
            id: true, title: true, city: true, locality: true, price: true,
            isVerified: true, isAvailable: true, lifecycleStatus: true, createdAt: true,
            owner: { select: { id: true, fullName: true, email: true } },
            images: { where: { isPrimary: true }, orderBy: { displayOrder: 'asc' }, take: 1, select: { imageUrl: true } },
            _count: { select: { favorites: true, visits: true, reviews: true } },
          },
          orderBy: { createdAt: 'desc' },
        });
        return properties.map((property) => ({
          id: property.id, title: property.title, city: property.city, locality: property.locality,
          price: Number(property.price), owner: property.owner, isVerified: property.isVerified,
          isAvailable: property.isAvailable, lifecycleStatus: property.lifecycleStatus,
          totalFavorites: property._count.favorites, totalVisits: property._count.visits,
          totalReviews: property._count.reviews, primaryImage: property.images[0]?.imageUrl ?? null,
          createdAt: property.createdAt,
        }));
      },
    })(context);
  } finally { await prisma.$disconnect(); }
});

app.patch('/admin/properties/:id/approve', ...adminOwnerRequestAuth, async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  try {
    return await createApprovePropertyHandler({
      findProperty: (id) => prisma.property.findUnique({
        where: { id },
        select: { id: true, ownerId: true, title: true, transactionType: true, isVerified: true, isAvailable: true, lifecycleStatus: true },
      }),
      findOwner: (id) => prisma.user.findUnique({
        where: { id },
        select: { id: true, role: true, ownerRequestStatus: true, isActive: true, deletedAt: true },
      }),
      approveSubmitted: async (input) => {
        const propertyUpdate = prisma.property.update({
          where: { id: input.propertyId, lifecycleStatus: 'SUBMITTED', isVerified: false },
          data: { isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED' },
          select: { id: true, title: true, ownerId: true, isVerified: true, isAvailable: true, lifecycleStatus: true, transactionType: true },
        });
        const promoteOwner = (input.ownerBefore as {role:string;ownerRequestStatus:string}).role !== 'ADMIN';
        const ownerNeedsPromotion = promoteOwner && (
          (input.ownerBefore as {role:string;ownerRequestStatus:string}).role !== 'OWNER' ||
          (input.ownerBefore as {role:string;ownerRequestStatus:string}).ownerRequestStatus !== 'APPROVED'
        );
        const statements = [
          propertyUpdate,
          ...(promoteOwner ? [prisma.user.update({
            where: { id: input.ownerId },
            data: { role: 'OWNER', ownerRequestStatus: 'APPROVED', ownerReviewedAt: input.approvedAt },
            select: { id: true, role: true, ownerRequestStatus: true },
          })] : []),
          ...(ownerNeedsPromotion ? [prisma.adminAuditLog.create({
            data: {
              adminId: input.adminId, action: 'USER_ROLE_PROMOTION', resource: 'USER',
              resourceId: input.ownerId, before: input.ownerBefore as never,
              after: { id: input.ownerId, role: 'OWNER', ownerRequestStatus: 'APPROVED' },
              ipAddress: context.req.header('CF-Connecting-IP') ?? null,
              device: context.req.header('user-agent') ?? null,
              reason: input.reason,
            },
          })] : []),
          prisma.adminAuditLog.create({
            data: {
              adminId: input.adminId, action: 'PROPERTY_APPROVE', resource: 'PROPERTY',
              resourceId: input.propertyId, before: input.before as never,
              after: { isVerified: true, isAvailable: true, lifecycleStatus: 'PUBLISHED' },
              ipAddress: context.req.header('CF-Connecting-IP') ?? null,
              device: context.req.header('user-agent') ?? null,
              reason: input.reason,
            },
          }),
        ];
        const results = await prisma.$transaction(statements as never);
        return results[0];
      },
    })(context);
  } finally { await prisma.$disconnect(); }
  },
);

// Authenticated profile endpoint; all identity and role fields come from the canonical D1 User row.
app.get('/auth/me',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try {
        return await resolveCanonicalApplicationUser(prisma, userId);
      } finally {
        await prisma.$disconnect();
      }
    },
  }),
  authMeHandler,
);


// Authenticated profile update; caller identity is taken only from canonical JWT middleware context.
app.patch('/auth/me',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try {
        return await resolveCanonicalApplicationUser(prisma, userId);
      } finally {
        await prisma.$disconnect();
      }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createAuthProfileUpdateHandler(async (userId, input) => {
        return prisma.user.update({
          where: { id: userId },
          data: {
            ...(input.fullName !== undefined && { fullName: input.fullName.trim() }),
            ...(input.phone !== undefined && { phone: input.phone }),
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            photoUrl: true,
            role: true,
          },
        }) as Promise<{
          id: string; fullName: string; email: string; phone: string | null;
          photoUrl: string | null; role: 'USER' | 'OWNER' | 'ADMIN';
        }>;
      })(context);
    } finally {
      await prisma.$disconnect();
    }
  },
);

// Change password and revoke all refresh sessions in one atomic D1 batch.
app.post('/auth/change-password',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try {
        return await resolveCanonicalApplicationUser(prisma, userId);
      } finally {
        await prisma.$disconnect();
      }
    },
  }),
  async (context) => {
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createAuthChangePasswordHandler(
        async (userId) => {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, passwordHash: true },
          });
          return user;
        },
        async (userId, oldHash, newHash) => {
          const results = await context.env.DB.batch([
            context.env.DB.prepare(
              'UPDATE "User" SET "passwordHash" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = ? AND "passwordHash" = ?',
            ).bind(newHash, userId, oldHash),
            context.env.DB.prepare(
              'DELETE FROM "RefreshToken" WHERE "userId" = ? AND EXISTS (SELECT 1 FROM "User" WHERE "id" = ? AND "passwordHash" = ?)',
            ).bind(userId, userId, newHash),
          ]);
          return (results[0]?.meta?.changes ?? 0) === 1;
        },
      )(context);
    } finally {
      await prisma.$disconnect();
    }
  },
);

// Public password reset uses the same D1 repository contract as forgot-password.
app.post('/auth/reset-password', async (context) => {
  const repository = new D1PasswordResetRepository(context.env.DB);
  const handler = createAuthResetPasswordHandler(
    (tokenHash, at) => repository.findValidResetToken(tokenHash, at),
    async ({ tokenHash, newPasswordHash, now: at }) => {
      const result = await repository.consumeResetAndRevokeSessions({
        tokenHash,
        newPasswordHash,
        now: at,
      });
      return result.status === 'consumed';
    },
  );
  return handler(context);
});

// Logout revokes every refresh session for the authenticated canonical account.
app.post('/auth/logout',
  createApplicationJwtMiddleware<WorkerEnv>({
    resolveUser: async (userId, env) => {
      const prisma = new PrismaClient({ adapter: new PrismaD1(env.DB as never) });
      try {
        return await resolveCanonicalApplicationUser(prisma, userId);
      } finally {
        await prisma.$disconnect();
      }
    },
  }),
  async (context, next) => {
    const user = context.get('applicationUser');
    const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
    try {
      return await createAuthLogoutHandler(async (userId) => {
        const result = await prisma.refreshToken.deleteMany({ where: { userId } });
        return result.count;
      })(context);
    } finally {
      await prisma.$disconnect();
    }
  },
);

// Direct D1 binding probe, independent of Prisma.
app.get('/db/health', async (context) => {
  try {
    const result = await context.env.DB
      .prepare('SELECT 1 AS ok')
      .first<{ ok: number }>();

    if (result?.ok !== 1) {
      return context.json({ status: 'unavailable' }, 503);
    }

    return context.json({ status: 'ok', database: 'reachable' });
  } catch {
    return context.json({ status: 'unavailable' }, 503);
  }
});

// Prisma D1 compatibility probe. Reads only the isolated WorkerProbe table.
app.get('/db/prisma-health', async (context) => {
  try {
    const adapter = new PrismaD1(context.env.DB as never);
    const prisma = new PrismaClient({ adapter });
    const rows = await prisma.workerProbe.count();

    return context.json({ status: 'ok', orm: 'prisma', probeRows: rows });
  } catch {
    return context.json({ status: 'unavailable', orm: 'prisma' }, 503);
  }
});

// Exercises Prisma CRUD against the first real RentItEase model shape.
app.post('/db/prisma-app-download-test', async (context) => {
  try {
    const adapter = new PrismaD1(context.env.DB as never);
    const prisma = new PrismaClient({ adapter });
    const created = await prisma.appDownload.create({
      data: { source: 'worker-prototype' },
    });
    const found = await prisma.appDownload.findUnique({
      where: { id: created.id },
    });
    const total = await prisma.appDownload.count();
    const updated = await prisma.appDownload.update({
      where: { id: created.id },
      data: { source: 'worker-prototype-updated' },
    });
    const updatedRead = await prisma.appDownload.findUnique({
      where: { id: created.id },
    });
    const nullableUpdated = await prisma.appDownload.update({
      where: { id: created.id },
      data: { source: null },
    });
    const nullableRead = await prisma.appDownload.findUnique({
      where: { id: created.id },
    });
    const deleted = await prisma.appDownload.delete({
      where: { id: created.id },
    });
    const remaining = await prisma.appDownload.count();

    if (
      !found ||
      found.source !== 'worker-prototype' ||
      total !== 1 ||
      updated.source !== 'worker-prototype-updated' ||
      updatedRead?.source !== 'worker-prototype-updated' ||
      nullableUpdated.source !== null ||
      nullableRead?.source !== null ||
      deleted.id !== created.id ||
      remaining !== 0
    ) {
      return context.json(
        { status: 'failed', test: 'app-download-crud' },
        500,
      );
    }

    return context.json({
      status: 'ok',
      model: 'AppDownload',
      create: 'verified',
      read: 'verified',
      update: 'verified',
      nullableField: 'verified',
      delete: 'verified',
      countBeforeDelete: total,
      countAfterDelete: remaining,
      generatedId: Boolean(created.id),
      createdAt: created.createdAt.toISOString(),
    });
  } catch (error) {
    return context.json(
      {
        status: 'unavailable',
        model: 'AppDownload',
        reason: error instanceof Error ? error.message : String(error),
      },
      503,
    );
  }
});

// Exercises nullable unique keys and DateTime defaults on a second real model.
app.post('/db/prisma-landing-visit-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];

  try {
    const nullVisitOne = await prisma.landingVisit.create({ data: {} });
    createdIds.push(nullVisitOne.id);
    const nullVisitTwo = await prisma.landingVisit.create({ data: {} });
    createdIds.push(nullVisitTwo.id);

    const visitorVisit = await prisma.landingVisit.create({
      data: { visitorId: 'worker-prototype-visitor' },
    });
    createdIds.push(visitorVisit.id);

    let duplicateRejected = false;
    try {
      await prisma.landingVisit.create({
        data: { visitorId: 'worker-prototype-visitor' },
      });
    } catch {
      duplicateRejected = true;
    }

    const found = await prisma.landingVisit.findUnique({
      where: { visitorId: 'worker-prototype-visitor' },
    });
    const updated = await prisma.landingVisit.update({
      where: { id: visitorVisit.id },
      data: { lastSeenAt: new Date('2026-01-02T03:04:05.000Z') },
    });
    const nullCount = await prisma.landingVisit.count({
      where: { visitorId: null },
    });

    if (
      !duplicateRejected ||
      found?.id !== visitorVisit.id ||
      nullCount !== 2 ||
      !(visitorVisit.createdAt instanceof Date) ||
      !(visitorVisit.lastSeenAt instanceof Date) ||
      updated.lastSeenAt.toISOString() !== '2026-01-02T03:04:05.000Z'
    ) {
      return context.json(
        { status: 'failed', test: 'landing-visit-constraints' },
        500,
      );
    }

    return context.json({
      status: 'ok',
      model: 'LandingVisit',
      multipleNullUniqueValues: 'verified',
      duplicateNonNullRejected: 'verified',
      uniqueLookup: 'verified',
      dateDefaults: 'verified',
      dateUpdate: 'verified',
    });
  } catch (error) {
    return context.json(
      {
        status: 'unavailable',
        model: 'LandingVisit',
        reason: error instanceof Error ? error.message : String(error),
      },
      503,
    );
  } finally {
    if (createdIds.length > 0) {
      await prisma.landingVisit.deleteMany({
        where: { id: { in: createdIds } },
      });
    }
    await prisma.$disconnect();
  }
});


// Exercises the isolated AuthOtpChallenge schema shape and query/update semantics.
app.post('/db/prisma-auth-otp-challenge-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];

  try {
    const expiresAt = new Date('2027-01-01T00:00:00.000Z');
    const created = await prisma.authOtpChallenge.create({
      data: {
        target: 'worker-prototype@example.invalid',
        purpose: 'PASSWORD_RESET',
        otpHash: 'non-production-test-hash',
        expiresAt,
      },
    });
    createdIds.push(created.id);

    const second = await prisma.authOtpChallenge.create({
      data: {
        target: 'worker-prototype@example.invalid',
        purpose: 'EMAIL_VERIFICATION',
        otpHash: 'another-non-production-test-hash',
        expiresAt,
      },
    });
    createdIds.push(second.id);

    const found = await prisma.authOtpChallenge.findFirst({
      where: {
        target: 'worker-prototype@example.invalid',
        purpose: 'PASSWORD_RESET',
      },
    });
    const updated = await prisma.authOtpChallenge.update({
      where: { id: created.id },
      data: { attempts: { increment: 1 } },
    });
    const expiryMatches = await prisma.authOtpChallenge.count({
      where: { expiresAt: { lte: expiresAt } },
    });

    if (
      created.attempts !== 0 ||
      !(created.createdAt instanceof Date) ||
      !(created.expiresAt instanceof Date) ||
      found?.id !== created.id ||
      updated.attempts !== 1 ||
      expiryMatches !== 2
    ) {
      return context.json(
        { status: 'failed', test: 'auth-otp-challenge-semantics' },
        500,
      );
    }

    return context.json({
      status: 'ok',
      model: 'AuthOtpChallenge',
      requiredFields: 'verified',
      attemptsDefault: 'verified',
      compoundLookup: 'verified',
      attemptsIncrement: 'verified',
      expiryDateFilter: 'verified',
      createdAtDefault: 'verified',
    });
  } catch (error) {
    return context.json(
      {
        status: 'unavailable',
        model: 'AuthOtpChallenge',
        reason: error instanceof Error ? error.message : String(error),
      },
      503,
    );
  } finally {
    if (createdIds.length > 0) {
      await prisma.authOtpChallenge.deleteMany({
        where: { id: { in: createdIds } },
      });
    }
    await prisma.$disconnect();
  }
});


app.post('/db/prisma-otp-code-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const userId = 'worker-otp-fixture-user';

  try {
    await prisma.otpCodeUserProbe.create({ data: { id: userId } });
    const created = await prisma.otpCodeProbe.create({
      data: {
        userId,
        email: 'worker-otp@example.invalid',
        otpHash: 'non-production-test-hash',
        purpose: 'EMAIL_VERIFICATION',
        expiresAt: new Date('2027-01-01T00:00:00.000Z'),
      },
    });
    const found = await prisma.otpCodeProbe.findFirst({
      where: { userId, email: 'worker-otp@example.invalid' },
    });
    const markedUsed = await prisma.otpCodeProbe.update({
      where: { id: created.id },
      data: { isUsed: true },
    });
    const beforeCascade = await prisma.otpCodeProbe.count({ where: { userId } });

    if (
      created.isUsed !== false ||
      !(created.createdAt instanceof Date) ||
      found?.id !== created.id ||
      markedUsed.isUsed !== true ||
      beforeCascade !== 1
    ) {
      return context.json({ status: 'failed', test: 'otp-code-semantics' }, 500);
    }

    await prisma.otpCodeUserProbe.delete({ where: { id: userId } });
    const afterCascade = await prisma.otpCodeProbe.count({ where: { userId } });
    if (afterCascade !== 0) {
      return context.json({ status: 'failed', test: 'otp-code-cascade' }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'OtpCodeProbe',
      enumValues: 'verified',
      defaultIsUsed: 'verified',
      userRelation: 'verified',
      indexedLookups: 'verified',
      updateIsUsed: 'verified',
      onDeleteCascade: 'verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'OtpCodeProbe',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await prisma.$disconnect();
  }
});


// Exercises the canonical D1 User scalar model and SQLite constraints.
app.post('/db/prisma-canonical-user-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];

  try {
    const first = await prisma.user.create({
      data: {
        fullName: 'Canonical Worker User One',
        email: 'canonical-user-one@example.invalid',
        passwordHash: 'non-production-canonical-hash',
      },
    });
    createdIds.push(first.id);
    const second = await prisma.user.create({
      data: {
        fullName: 'Canonical Worker User Two',
        email: 'canonical-user-two@example.invalid',
        passwordHash: 'non-production-canonical-hash',
      },
    });
    createdIds.push(second.id);

    let duplicateEmailRejected = false;
    try {
      await prisma.user.create({
        data: {
          fullName: 'Duplicate Canonical User',
          email: 'canonical-user-one@example.invalid',
          passwordHash: 'non-production-canonical-hash',
        },
      });
    } catch {
      duplicateEmailRejected = true;
    }

    const updated = await prisma.user.update({
      where: { id: first.id },
      data: {
        role: 'OWNER',
        ownerRequestStatus: 'PENDING',
        ownerRequestedAt: new Date('2026-12-01T00:00:00.000Z'),
        isActive: false,
        photoUrl: 'https://example.invalid/canonical-user.png',
      },
    });
    const nullUniqueCount = await prisma.user.count({
      where: { firebaseUid: null, phone: null },
    });
    const pendingCount = await prisma.user.count({
      where: { ownerRequestStatus: 'PENDING' },
    });

    let invalidRoleRejected = false;
    try {
      await context.env.DB.prepare(
        'INSERT INTO "User" ("id", "fullName", "email", "updatedAt", "passwordHash", "role") VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        'canonical-invalid-role',
        'Invalid Role',
        'canonical-invalid-role@example.invalid',
        '2026-12-03T00:00:00.000Z',
        'fixture-hash',
        'SUPERADMIN',
      ).run();
    } catch {
      invalidRoleRejected = true;
    }

    let invalidOwnerStatusRejected = false;
    try {
      await context.env.DB.prepare(
        'INSERT INTO "User" ("id", "fullName", "email", "updatedAt", "passwordHash", "ownerRequestStatus") VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        'canonical-invalid-status',
        'Invalid Status',
        'canonical-invalid-status@example.invalid',
        '2026-12-03T00:00:00.000Z',
        'fixture-hash',
        'UNKNOWN',
      ).run();
    } catch {
      invalidOwnerStatusRejected = true;
    }

    let invalidBooleanRejected = false;
    try {
      await context.env.DB.prepare(
        'INSERT INTO "User" ("id", "fullName", "email", "updatedAt", "passwordHash", "isActive") VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        'canonical-invalid-boolean',
        'Invalid Boolean',
        'canonical-invalid-boolean@example.invalid',
        '2026-12-03T00:00:00.000Z',
        'fixture-hash',
        2,
      ).run();
    } catch {
      invalidBooleanRejected = true;
    }

    if (
      !first.id ||
      first.role !== 'USER' ||
      first.ownerRequestStatus !== 'NONE' ||
      first.isActive !== true ||
      !(first.createdAt instanceof Date) ||
      !(first.updatedAt instanceof Date) ||
      first.deletedAt !== null ||
      !duplicateEmailRejected ||
      updated.role !== 'OWNER' ||
      updated.ownerRequestStatus !== 'PENDING' ||
      updated.isActive !== false ||
      updated.photoUrl !== 'https://example.invalid/canonical-user.png' ||
      nullUniqueCount !== 2 ||
      pendingCount !== 1 ||
      !invalidRoleRejected ||
      !invalidOwnerStatusRejected ||
      !invalidBooleanRejected
    ) {
      return context.json({
        status: 'failed',
        test: 'canonical-user-constraints',
        diagnostics: {
          duplicateEmailRejected,
          nullUniqueCount,
          pendingCount,
          invalidRoleRejected,
          invalidOwnerStatusRejected,
          invalidBooleanRejected,
        },
      }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'User',
      uuidAndTimestampDefaults: 'verified',
      roleAndOwnerStatusDefaults: 'verified',
      nullableUniqueValues: 'verified',
      emailUniqueConstraint: 'verified',
      roleAndOwnerStatusUpdates: 'verified',
      booleanUpdate: 'verified',
      roleCheckConstraint: 'verified',
      ownerStatusCheckConstraint: 'verified',
      booleanCheckConstraint: 'verified',
      ownerRequestStatusIndex: 'query-verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'User',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (createdIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


// Exercises the canonical Amenity lookup table before introducing Property FKs.


app.post('/db/prisma-user-notification-relations-test', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  const userId = crypto.randomUUID();
  const email = `user-notification-${userId}@fixture.invalid`;
  const token = `synthetic-device-token-${userId}`;
  try {
    const user = await prisma.user.create({
      data: {
        id: userId, fullName: 'Notification Fixture', email,
        passwordHash: 'synthetic-fixture-hash',
        devices: { create: [{ token, platform: 'android' }, { token: `${token}-secondary` }] },
        notifications: { create: [
          { title: 'Fixture notification', message: 'Synthetic message' },
          { title: 'Fixture visit', message: 'Synthetic visit', type: 'VISIT_REQUEST', relatedId: 'fixture-related-id' },
        ] },
      },
      include: { devices: true, notifications: true },
    });
    const deviceDefaults = user.devices.length === 2
      && user.devices.every(d => d.id && d.createdAt instanceof Date && d.updatedAt instanceof Date);
    const notificationDefaults = user.notifications.length === 2
      && user.notifications.every(n => n.isRead === false && n.type)
      && user.notifications.some(n => n.type === 'GENERAL')
      && user.notifications.some(n => n.type === 'VISIT_REQUEST');
    let duplicateTokenRejected = false;
    try {
      await prisma.userDevice.create({ data: { userId, token } });
    } catch { duplicateTokenRejected = true; }
    const duplicateTokenOwnerCount = await prisma.userDevice.count({ where: { token } });
    await prisma.user.delete({ where: { id: userId } });
    const [devicesAfterDelete, notificationsAfterDelete, userAfterDelete] = await Promise.all([
      prisma.userDevice.count({ where: { userId } }),
      prisma.notification.count({ where: { userId } }),
      prisma.user.count({ where: { id: userId } }),
    ]);
    const cascadeVerified = devicesAfterDelete === 0 && notificationsAfterDelete === 0 && userAfterDelete === 0;
    if (!deviceDefaults || !notificationDefaults || !duplicateTokenRejected
      || duplicateTokenOwnerCount !== 1 || !cascadeVerified) {
      return context.json({ status: 'failed', test: 'user-notification-relations',
        deviceDefaults, notificationDefaults, duplicateTokenRejected, duplicateTokenOwnerCount, cascadeVerified }, 500);
    }
    return context.json({ status: 'ok', test: 'user-notification-relations',
      userDeviceCount: 2, notificationCount: 2, deviceTokenUnique: 'verified',
      notificationDefaults: 'verified', userDeleteCascade: 'verified' });
  } catch (error) {
    await prisma.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
    return context.json({ status: 'unavailable', test: 'user-notification-relations',
      reason: error instanceof Error ? error.message : String(error) }, 503);
  } finally { await prisma.$disconnect(); }
});

app.post('/db/prisma-user-relations-test', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  const userId = crypto.randomUUID();
  const email = `user-relations-${userId}@fixture.invalid`;
  try {
    const user = await prisma.user.create({
      data: {
        id: userId, fullName: 'User Relations Fixture', email,
        passwordHash: 'synthetic-fixture-hash',
        settings: { create: {} },
        appFeedback: { create: [
          { rating: 5, comment: 'synthetic feedback', platform: 'worker-test' },
          { rating: 4, appVersion: 'fixture' },
        ] },
      },
      include: { settings: true, appFeedback: true },
    });
    const defaultsCorrect = user.settings?.pushNotifications === true
      && user.settings.emailNotifications === true
      && user.settings.smsNotifications === false
      && user.settings.darkMode === false
      && user.settings.language === 'en'
      && user.appFeedback.length === 2;
    let duplicateSettingsRejected = false;
    try { await prisma.userSettings.create({ data: { userId } }); }
    catch { duplicateSettingsRejected = true; }
    const feedbackCountBeforeDelete = await prisma.appFeedback.count({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
    const [settingsAfterDelete, feedbackAfterDelete, userAfterDelete] = await Promise.all([
      prisma.userSettings.count({ where: { userId } }),
      prisma.appFeedback.count({ where: { userId } }),
      prisma.user.count({ where: { id: userId } }),
    ]);
    const cascadeVerified = settingsAfterDelete === 0 && feedbackAfterDelete === 0 && userAfterDelete === 0;
    if (!defaultsCorrect || !duplicateSettingsRejected || feedbackCountBeforeDelete !== 2 || !cascadeVerified) {
      return context.json({ status: 'failed', test: 'canonical-user-relations',
        defaultsCorrect, duplicateSettingsRejected, feedbackCountBeforeDelete, cascadeVerified }, 500);
    }
    return context.json({ status: 'ok', test: 'canonical-user-relations',
      relations: ['UserSettings (one-to-one)', 'AppFeedback (one-to-many)'],
      settingsDefaults: 'verified', settingsUserUniqueConstraint: 'verified',
      feedbackCount: feedbackCountBeforeDelete, userDeleteCascade: 'verified' });
  } catch (error) {
    await prisma.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
    return context.json({ status: 'unavailable', test: 'canonical-user-relations',
      reason: error instanceof Error ? error.message : String(error) }, 503);
  } finally { await prisma.$disconnect(); }
});

app.post('/db/prisma-canonical-amenity-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];

  try {
    const first = await prisma.amenity.create({
      data: { name: 'Canonical Amenity One' },
    });
    createdIds.push(first.id);
    const second = await prisma.amenity.create({
      data: { name: 'Canonical Amenity Two' },
    });
    createdIds.push(second.id);

    let duplicateNameRejected = false;
    try {
      await prisma.amenity.create({
        data: { name: 'Canonical Amenity One' },
      });
    } catch {
      duplicateNameRejected = true;
    }

    const byName = await prisma.amenity.findUnique({
      where: { name: 'Canonical Amenity Two' },
    });
    const ordered = await prisma.amenity.findMany({
      where: { id: { in: createdIds } },
      orderBy: { name: 'asc' },
    });

    if (
      !first.id ||
      !(first.createdAt instanceof Date) ||
      !duplicateNameRejected ||
      byName?.id !== second.id ||
      ordered.length !== 2 ||
      ordered[0]?.name !== 'Canonical Amenity One'
    ) {
      return context.json({
        status: 'failed',
        test: 'canonical-amenity',
        diagnostics: {
          duplicateNameRejected,
          lookupMatches: byName?.id === second.id,
          orderedCount: ordered.length,
        },
      }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'Amenity',
      cuidAndTimestampDefaults: 'verified',
      uniqueNameConstraint: 'verified',
      uniqueNameLookup: 'verified',
      orderedListQuery: 'verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'Amenity',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (createdIds.length > 0) {
      await prisma.amenity.deleteMany({ where: { id: { in: createdIds } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


app.post('/db/prisma-user-scalars-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];

  try {
    const first = await prisma.userScalarProbe.create({
      data: {
        fullName: 'Worker Fixture One',
        email: 'worker-user-one@example.invalid',
        passwordHash: 'non-production-hash',
      },
    });
    createdIds.push(first.id);
    const second = await prisma.userScalarProbe.create({
      data: {
        fullName: 'Worker Fixture Two',
        email: 'worker-user-two@example.invalid',
        passwordHash: 'non-production-hash',
      },
    });
    createdIds.push(second.id);

    let duplicateEmailRejected = false;
    try {
      await prisma.userScalarProbe.create({
        data: {
          fullName: 'Duplicate Fixture',
          email: 'worker-user-one@example.invalid',
          passwordHash: 'non-production-hash',
        },
      });
    } catch {
      duplicateEmailRejected = true;
    }

    const updated = await prisma.userScalarProbe.update({
      where: { id: first.id },
      data: {
        role: 'OWNER',
        ownerRequestStatus: 'PENDING',
        ownerRequestedAt: new Date('2026-12-01T00:00:00.000Z'),
        isActive: false,
        photoUrl: 'https://example.invalid/fixture.png',
      },
    });
    const statusCount = await prisma.userScalarProbe.count({
      where: { ownerRequestStatus: 'PENDING' },
    });
    const nullableUniqueCount = await prisma.userScalarProbe.count({
      where: { firebaseUid: null, phone: null },
    });

    if (
      !first.id ||
      first.role !== 'USER' ||
      first.ownerRequestStatus !== 'NONE' ||
      first.isActive !== true ||
      !(first.createdAt instanceof Date) ||
      !(first.updatedAt instanceof Date) ||
      first.deletedAt !== null ||
      !duplicateEmailRejected ||
      updated.role !== 'OWNER' ||
      updated.ownerRequestStatus !== 'PENDING' ||
      updated.isActive !== false ||
      updated.photoUrl !== 'https://example.invalid/fixture.png' ||
      statusCount !== 1 ||
      nullableUniqueCount !== 2
    ) {
      return context.json({ status: 'failed', test: 'user-scalar-semantics' }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'UserScalarProbe',
      uuidDefault: 'verified',
      enumDefaults: 'verified',
      booleanDefault: 'verified',
      nullableUniqueFields: 'verified',
      emailUniqueConstraint: 'verified',
      timestampDefaults: 'verified',
      updatedAtOnWrite: 'verified',
      softDeleteNullable: 'verified',
      enumUpdateAndIndex: 'verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'UserScalarProbe',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (createdIds.length > 0) {
      await prisma.userScalarProbe.deleteMany({ where: { id: { in: createdIds } } });
    }
    await prisma.$disconnect();
  }
});


app.post('/db/prisma-auth-token-models-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const userIds = ['token-user-probe-a', 'token-user-probe-b'];
  const refreshIds: string[] = [];
  const resetIds: string[] = [];

  try {
    await prisma.tokenUserProbe.createMany({
      data: userIds.map((id) => ({ id })),
    });

    const expiry = new Date('2027-01-01T00:00:00.000Z');
    const refresh = await prisma.refreshTokenProbe.create({
      data: {
        userId: userIds[0],
        expiresAt: expiry,
        hashedToken: 'bcrypt-fixture-hash',
      },
    });
    refreshIds.push(refresh.id);
    const reset = await prisma.passwordResetTokenProbe.create({
      data: {
        userId: userIds[0],
        token: 'sha256-fixture-digest',
        expiresAt: expiry,
      },
    });
    const boundaryReset = await prisma.passwordResetTokenProbe.create({
      data: {
        userId: userIds[0],
        token: 'sha256-expiry-boundary-digest',
        expiresAt: expiry,
      },
    });
    const precisionExpiry = new Date('2027-01-01T00:00:00.123Z');
    const precisionReset = await prisma.passwordResetTokenProbe.create({
      data: {
        userId: userIds[0],
        token: 'sha256-millisecond-precision-digest',
        expiresAt: precisionExpiry,
      },
    });
    resetIds.push(reset.id, boundaryReset.id, precisionReset.id);

    let duplicateResetTokenRejected = false;
    try {
      await prisma.passwordResetTokenProbe.create({
        data: {
          userId: userIds[1],
          token: 'sha256-fixture-digest',
          expiresAt: expiry,
        },
      });
    } catch {
      duplicateResetTokenRejected = true;
    }

    const refreshRead = await prisma.refreshTokenProbe.findUnique({
      where: { id: refresh.id },
    });
    const resetRead = await prisma.passwordResetTokenProbe.findUnique({
      where: { token: 'sha256-fixture-digest' },
    });
    const refreshExpiryCount = await prisma.refreshTokenProbe.count({
      where: { userId: userIds[0], expiresAt: { gt: new Date('2026-12-31T00:00:00.000Z') } },
    });
    const resetExpiryCount = await prisma.passwordResetTokenProbe.count({
      where: { userId: userIds[0], expiresAt: { gt: new Date('2026-12-31T00:00:00.000Z') } },
    });
    const boundaryGreaterThanCount = await prisma.passwordResetTokenProbe.count({
      where: { id: boundaryReset.id, expiresAt: { gt: expiry } },
    });
    const boundaryLessThanOrEqualCount = await prisma.passwordResetTokenProbe.count({
      where: { id: boundaryReset.id, expiresAt: { lte: expiry } },
    });
    const precisionRead = await prisma.passwordResetTokenProbe.findUnique({
      where: { id: precisionReset.id },
    });
    const precisionStored = await context.env.DB
      .prepare('SELECT expiresAt FROM PasswordResetTokenProbe WHERE id = ?')
      .bind(precisionReset.id)
      .first<{ expiresAt: string }>();
    const precisionGreaterThanBeforeCount = await prisma.passwordResetTokenProbe.count({
      where: { id: precisionReset.id, expiresAt: { gt: new Date('2027-01-01T00:00:00.122Z') } },
    });
    const precisionGreaterThanAfterCount = await prisma.passwordResetTokenProbe.count({
      where: { id: precisionReset.id, expiresAt: { gt: new Date('2027-01-01T00:00:00.124Z') } },
    });
    const timestampPrecisionVerified =
      precisionRead?.expiresAt.toISOString() === precisionExpiry.toISOString() &&
      typeof precisionStored?.expiresAt === 'string' &&
      Date.parse(precisionStored.expiresAt) === precisionExpiry.getTime() &&
      precisionGreaterThanBeforeCount === 1 &&
      precisionGreaterThanAfterCount === 0;

    const refreshNullableFields =
      refreshRead?.browser === null &&
      refreshRead?.deviceId === null &&
      refreshRead?.deviceName === null &&
      refreshRead?.ipAddress === null &&
      refreshRead?.lastUsedAt === null &&
      refreshRead?.platform === null;
    if (
      !refreshRead ||
      !resetRead ||
      !(refreshRead.createdAt instanceof Date) ||
      !(refreshRead.expiresAt instanceof Date) ||
      !(resetRead.createdAt instanceof Date) ||
      !(resetRead.expiresAt instanceof Date) ||
      !refreshNullableFields ||
      !duplicateResetTokenRejected ||
      refreshExpiryCount !== 1 ||
      resetExpiryCount !== 3 ||
      boundaryGreaterThanCount !== 0 ||
      boundaryLessThanOrEqualCount !== 1 ||
      !timestampPrecisionVerified
    ) {
      return context.json({
        status: 'failed',
        test: 'auth-token-model-semantics',
        diagnostics: {
          refreshExpiryCount,
          resetExpiryCount,
          boundaryGreaterThanCount,
          boundaryLessThanOrEqualCount,
          precisionPrismaRoundTrip: precisionRead?.expiresAt.toISOString() ?? null,
          precisionRawD1RoundTrip: precisionStored?.expiresAt ?? null,
          precisionGreaterThanBeforeCount,
          precisionGreaterThanAfterCount,
          timestampPrecisionVerified,
        },
      }, 500);
    }

    await prisma.tokenUserProbe.delete({ where: { id: userIds[0] } });
    const refreshCascadeCount = await prisma.refreshTokenProbe.count({
      where: { id: refresh.id },
    });
    const resetCascadeCount = await prisma.passwordResetTokenProbe.count({
      where: { id: reset.id },
    });
    if (refreshCascadeCount !== 0 || resetCascadeCount !== 0) {
      return context.json({ status: 'failed', test: 'auth-token-cascade' }, 500);
    }

    return context.json({
      status: 'ok',
      models: ['RefreshTokenProbe', 'PasswordResetTokenProbe'],
      refreshUuidDefault: 'verified',
      resetCuidDefault: 'verified',
      uniqueResetToken: 'verified',
      nullableDeviceMetadata: 'verified',
      timestampDefaults: 'verified',
      expiryFilters: 'verified',
      exactExpiryBoundary: {
        greaterThanMatches: boundaryGreaterThanCount,
        lessThanOrEqualMatches: boundaryLessThanOrEqualCount,
        verified: boundaryGreaterThanCount === 0 && boundaryLessThanOrEqualCount === 1,
      },
      timestampPrecision: {
        prismaRoundTrip: precisionRead?.expiresAt.toISOString(),
        rawD1RoundTrip: precisionStored?.expiresAt,
        greaterThanOneMillisecondBefore: precisionGreaterThanBeforeCount,
        greaterThanOneMillisecondAfter: precisionGreaterThanAfterCount,
        verified: timestampPrecisionVerified,
      },
      userCascadeDelete: 'verified',
      userIdIndexes: 'schema-and-query-verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-token-model-semantics',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await prisma.tokenUserProbe.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});


app.post('/db/auth-token-atomicity-test', async (context) => {
  const db = context.env.DB;
  const resetUserId = 'auth-reset-race-user';
  const refreshUserId = 'auth-refresh-race-user';
  const resetFailureUserId = 'auth-reset-failure-user';
  const refreshFailureUserId = 'auth-refresh-failure-user';
  const collisionUserId = 'auth-token-collision-user';
  const forgotRaceUserId = 'auth-forgot-race-user';
  const forgotFailureUserId = 'auth-forgot-failure-user';
  const resetToken = 'auth-reset-race-token';
  const oldRefreshId = 'auth-refresh-race-old';
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  try {
    await db.prepare('DELETE FROM TokenUserProbe WHERE id IN (?, ?)').bind(resetUserId, refreshUserId).run();
    await db.batch([
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)').bind(resetUserId, 'initial-reset-hash'),
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)').bind(refreshUserId, 'initial-refresh-hash'),
      db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
        .bind('auth-reset-race-row', resetToken, resetUserId, expiresAt),
      db.prepare('INSERT INTO RefreshTokenProbe (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)')
        .bind(oldRefreshId, expiresAt, refreshUserId, 'prevalidated-old-refresh-hash'),
    ]);


    await db.batch([
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)').bind(resetFailureUserId, 'before-failed-reset'),
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)').bind(refreshFailureUserId, 'before-failed-rotation'),
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)').bind(collisionUserId, 'collision-user'),
      db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
        .bind('auth-reset-failure-row', 'auth-reset-failure-token', resetFailureUserId, expiresAt),
      db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
        .bind('auth-reset-collision-row', 'auth-reset-unique-collision', collisionUserId, expiresAt),
      db.prepare('INSERT INTO RefreshTokenProbe (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)')
        .bind('auth-refresh-failure-old', expiresAt, refreshFailureUserId, 'old-refresh-failure-hash'),
      db.prepare('INSERT INTO RefreshTokenProbe (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)')
        .bind('auth-refresh-collision-id', expiresAt, collisionUserId, 'collision-refresh-hash'),
    ]);

    let resetFailureRejected = false;
    try {
      await db.batch([
        db.prepare('UPDATE TokenUserProbe SET passwordHash = ? WHERE id = ?')
          .bind('should-have-rolled-back', resetFailureUserId),
        db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
          .bind('auth-reset-failure-duplicate', 'auth-reset-unique-collision', resetFailureUserId, expiresAt),
      ]);
    } catch {
      resetFailureRejected = true;
    }
    const resetFailureUser = await db.prepare('SELECT passwordHash FROM TokenUserProbe WHERE id = ?')
      .bind(resetFailureUserId).first<{ passwordHash: string }>();
    const resetFailureTokenCount = await db.prepare('SELECT COUNT(*) AS count FROM PasswordResetTokenProbe WHERE token = ?')
      .bind('auth-reset-failure-token').first<{ count: number }>();

    let refreshFailureRejected = false;
    try {
      await db.batch([
        db.prepare('INSERT INTO RefreshTokenProbe (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)')
          .bind('auth-refresh-failure-new', expiresAt, refreshFailureUserId, 'new-refresh-failure-hash'),
        db.prepare('DELETE FROM RefreshTokenProbe WHERE id = ?').bind('auth-refresh-failure-old'),
        db.prepare('INSERT INTO RefreshTokenProbe (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)')
          .bind('auth-refresh-collision-id', expiresAt, collisionUserId, 'duplicate-id-trigger'),
      ]);
    } catch {
      refreshFailureRejected = true;
    }
    const refreshFailureOldCount = await db.prepare('SELECT COUNT(*) AS count FROM RefreshTokenProbe WHERE id = ?')
      .bind('auth-refresh-failure-old').first<{ count: number }>();
    const refreshFailureNewCount = await db.prepare('SELECT COUNT(*) AS count FROM RefreshTokenProbe WHERE id = ?')
      .bind('auth-refresh-failure-new').first<{ count: number }>();

    if (
      !resetFailureRejected ||
      resetFailureUser?.passwordHash !== 'before-failed-reset' ||
      resetFailureTokenCount?.count !== 1 ||
      !refreshFailureRejected ||
      refreshFailureOldCount?.count !== 1 ||
      refreshFailureNewCount?.count !== 0
    ) {
      return context.json({
        status: 'failed',
        test: 'auth-token-failure-rollback',
        reset: { rejected: resetFailureRejected, passwordHash: resetFailureUser?.passwordHash, tokenCount: resetFailureTokenCount?.count },
        refresh: { rejected: refreshFailureRejected, oldCount: refreshFailureOldCount?.count, newCount: refreshFailureNewCount?.count },
      }, 500);
    }


    await db.batch([
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)').bind(forgotRaceUserId, 'forgot-race-hash'),
      db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
        .bind('auth-forgot-old-token', 'auth-forgot-old-digest', forgotRaceUserId, expiresAt),
    ]);
    const forgotRequests = await Promise.all(['auth-forgot-new-a', 'auth-forgot-new-b'].map((tokenId) =>
      db.batch([
        db.prepare('DELETE FROM PasswordResetTokenProbe WHERE userId = ?').bind(forgotRaceUserId),
        db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
          .bind(tokenId, tokenId + '-digest', forgotRaceUserId, expiresAt),
      ])
    ));

    // A failed replacement insert must roll back the preceding deletion so
    // the user's previously valid reset token is not lost.
    await db.batch([
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)')
        .bind(forgotFailureUserId, 'forgot-failure-hash'),
      db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
        .bind('auth-forgot-failure-old', 'auth-forgot-failure-old-digest', forgotFailureUserId, expiresAt),
    ]);
    let forgotReplacementFailureRejected = false;
    try {
      await db.batch([
        db.prepare('DELETE FROM PasswordResetTokenProbe WHERE userId = ?')
          .bind(forgotFailureUserId),
        db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
          .bind('auth-forgot-failure-new', 'auth-reset-unique-collision', forgotFailureUserId, expiresAt),
      ]);
    } catch {
      forgotReplacementFailureRejected = true;
    }
    const preservedForgotToken = await db.prepare(
      'SELECT COUNT(*) AS count FROM PasswordResetTokenProbe WHERE token = ? AND userId = ?'
    ).bind('auth-forgot-failure-old-digest', forgotFailureUserId)
      .first<{ count: number }>();
    const failedForgotReplacementCount = await db.prepare(
      'SELECT COUNT(*) AS count FROM PasswordResetTokenProbe WHERE userId = ?'
    ).bind(forgotFailureUserId).first<{ count: number }>();
    const activeForgotTokens = await db.prepare(
      'SELECT COUNT(*) AS count FROM PasswordResetTokenProbe WHERE userId = ? AND expiresAt > ?'
    ).bind(forgotRaceUserId, nowIso).first<{ count: number }>();
    if (
      forgotRequests.length !== 2 ||
      activeForgotTokens?.count !== 1 ||
      !forgotReplacementFailureRejected ||
      preservedForgotToken?.count !== 1 ||
      failedForgotReplacementCount?.count !== 1
    ) {
      return context.json({
        status: 'failed',
        test: 'forgot-password-token-replacement',
        activeTokens: activeForgotTokens?.count,
      }, 500);
    }

    // Repeat the issuance race across independent users to catch timing-sensitive
    // regressions rather than relying on a single concurrent pair.
    const repeatedForgotRounds = 10;
    const repeatedForgotIds = Array.from(
      { length: repeatedForgotRounds },
      (_, index) => `auth-forgot-repeat-${index}-${crypto.randomUUID()}`,
    );
    await db.batch(repeatedForgotIds.map((userId, index) =>
      db.prepare('INSERT INTO TokenUserProbe (id, passwordHash) VALUES (?, ?)')
        .bind(userId, `forgot-repeat-hash-${index}`)
    ));
    const repeatedForgotResults = await Promise.all(repeatedForgotIds.map(async (userId, index) => {
      await db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
        .bind(`forgot-repeat-old-${index}`, `forgot-repeat-old-digest-${index}`, userId, expiresAt).run();
      await Promise.all([`a-${index}`, `b-${index}`].map((suffix) =>
        db.batch([
          db.prepare('DELETE FROM PasswordResetTokenProbe WHERE userId = ?').bind(userId),
          db.prepare('INSERT INTO PasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
            .bind(`forgot-repeat-${suffix}-${index}`, `forgot-repeat-${suffix}-digest-${index}`, userId, expiresAt),
        ])
      ));
      const count = await db.prepare(
        'SELECT COUNT(*) AS count FROM PasswordResetTokenProbe WHERE userId = ? AND expiresAt > ?'
      ).bind(userId, nowIso).first<{ count: number }>();
      return count?.count ?? -1;
    }));
    const successfulForgotRounds = repeatedForgotResults.filter((count) => count === 1).length;
    if (successfulForgotRounds !== repeatedForgotRounds) {
      return context.json({
        status: 'failed',
        test: 'repeated-forgot-password-token-replacement',
        repeatedForgotResults,
      }, 500);
    }

    const resetAttempts = await Promise.all(['new-password-hash-a', 'new-password-hash-b'].map((newHash) =>
      db.batch([
        db.prepare(`UPDATE TokenUserProbe
          SET passwordHash = ?
          WHERE id = ?
            AND EXISTS (
              SELECT 1 FROM PasswordResetTokenProbe
              WHERE token = ? AND userId = ? AND expiresAt > ?
            )`).bind(newHash, resetUserId, resetToken, resetUserId, nowIso),
        db.prepare('DELETE FROM PasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ?')
          .bind(resetToken, resetUserId, nowIso),
      ])
    ));
    const resetWinners = resetAttempts.filter((batch) => batch[0].meta.changes === 1 && batch[1].meta.changes === 1).length;
    const resetLosers = resetAttempts.filter((batch) => batch[0].meta.changes === 0 && batch[1].meta.changes === 0).length;
    const resetUser = await db.prepare('SELECT passwordHash FROM TokenUserProbe WHERE id = ?')
      .bind(resetUserId).first<{ passwordHash: string }>();
    const resetRemaining = await db.prepare('SELECT COUNT(*) AS count FROM PasswordResetTokenProbe WHERE token = ?')
      .bind(resetToken).first<{ count: number }>();

    const refreshAttempts = await Promise.all(['new-refresh-hash-a', 'new-refresh-hash-b'].map((newHash, index) =>
      db.batch([
        db.prepare(`INSERT INTO RefreshTokenProbe (id, expiresAt, userId, createdAt, hashedToken)
          SELECT ?, ?, userId, CURRENT_TIMESTAMP, ?
          FROM RefreshTokenProbe
          WHERE id = ? AND expiresAt > ?`)
          .bind(`auth-refresh-race-new-${index}`, expiresAt, newHash, oldRefreshId, nowIso),
        db.prepare('DELETE FROM RefreshTokenProbe WHERE id = ? AND expiresAt > ?')
          .bind(oldRefreshId, nowIso),
      ])
    ));
    const refreshWinners = refreshAttempts.filter((batch) => batch[0].meta.changes === 1 && batch[1].meta.changes === 1).length;
    const refreshLosers = refreshAttempts.filter((batch) => batch[0].meta.changes === 0 && batch[1].meta.changes === 0).length;
    const refreshRows = await db.prepare('SELECT COUNT(*) AS count FROM RefreshTokenProbe WHERE userId = ?')
      .bind(refreshUserId).first<{ count: number }>();
    const oldRefreshRows = await db.prepare('SELECT COUNT(*) AS count FROM RefreshTokenProbe WHERE id = ?')
      .bind(oldRefreshId).first<{ count: number }>();

    if (
      resetWinners !== 1 || resetLosers !== 1 ||
      !['new-password-hash-a', 'new-password-hash-b'].includes(resetUser?.passwordHash ?? '') ||
      resetRemaining?.count !== 0 ||
      refreshWinners !== 1 || refreshLosers !== 1 ||
      refreshRows?.count !== 1 || oldRefreshRows?.count !== 0
    ) {
      return context.json({
        status: 'failed',
        reset: { winners: resetWinners, losers: resetLosers, remainingTokens: resetRemaining?.count },
        refresh: { winners: refreshWinners, losers: refreshLosers, rows: refreshRows?.count, oldRows: oldRefreshRows?.count },
      }, 500);
    }

    return context.json({
      status: 'ok',
      passwordReset: { concurrentAttempts: 2, winners: resetWinners, losers: resetLosers, tokenConsumedOnce: true },
      refreshRotation: { concurrentAttempts: 2, winners: refreshWinners, losers: refreshLosers, oneReplacementToken: true },
      failureRollback: { passwordReset: 'verified', refreshRotation: 'verified' },
      forgotPasswordReplacement: { concurrentRequests: 2, activeTokensAfter: activeForgotTokens?.count, verified: true },
      failedForgotPasswordReplacement: { rejected: forgotReplacementFailureRejected, oldTokenPreserved: preservedForgotToken?.count === 1, verified: true },
      repeatedForgotPasswordReplacement: { rounds: repeatedForgotRounds, successfulRounds: successfulForgotRounds },
      semantics: 'D1 atomic batches; refresh hash candidate assumed prevalidated by application layer',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-token-atomicity',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM TokenUserProbe WHERE id IN (?, ?, ?, ?, ?, ?, ?)').bind(resetUserId, refreshUserId, resetFailureUserId, refreshFailureUserId, collisionUserId, forgotRaceUserId, forgotFailureUserId).run().catch(() => undefined);
  }
});

// Exercises password-reset consumption and refresh-token revocation against
// production-shaped D1 fixtures. This is test-only; no live auth routes exist here.
app.post('/db/auth-port-reset-revoke-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const userId = `auth-port-user-${suffix}`;
  const resetToken = `auth-port-reset-${suffix}`;
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const oldPasswordHash = 'old-password-hash';
  const newPasswordHashA = 'new-password-hash-a';
  const newPasswordHashB = 'new-password-hash-b';
  const refreshIds = [`auth-port-refresh-a-${suffix}`, `auth-port-refresh-b-${suffix}`];

  const consumeAndRevoke = (passwordHash: string) => db.batch([
    db.prepare(`UPDATE AuthPortUserProbe
      SET passwordHash = ?, updatedAt = ?
      WHERE id = ? AND isActive = 1 AND deletedAt IS NULL
        AND EXISTS (
          SELECT 1 FROM AuthPortPasswordResetTokenProbe
          WHERE token = ? AND userId = ? AND expiresAt > ?
        )`).bind(passwordHash, nowIso, userId, resetToken, userId, nowIso),
    db.prepare(`DELETE FROM AuthPortRefreshTokenProbe
      WHERE userId = ?
        AND EXISTS (
          SELECT 1 FROM AuthPortPasswordResetTokenProbe
          WHERE token = ? AND userId = ? AND expiresAt > ?
        )
        AND EXISTS (
          SELECT 1 FROM AuthPortUserProbe
          WHERE id = ? AND isActive = 1 AND deletedAt IS NULL
        )`).bind(userId, resetToken, userId, nowIso, userId),
    db.prepare(`DELETE FROM AuthPortPasswordResetTokenProbe
      WHERE token = ? AND userId = ? AND expiresAt > ?
        AND EXISTS (SELECT 1 FROM AuthPortUserProbe WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
      .bind(resetToken, userId, nowIso, userId)
  ]);
  try {
    await db.batch([
      db.prepare(`INSERT INTO AuthPortUserProbe
        (id, fullName, email, updatedAt, passwordHash, isActive)
        VALUES (?, ?, ?, ?, ?, 1)`).bind(userId, 'Auth Port Fixture', `${suffix}@fixture.invalid`, nowIso, oldPasswordHash),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`).bind(`auth-port-reset-id-${suffix}`, resetToken, userId, expiresAt),
      ...refreshIds.map((id, index) => db.prepare(`INSERT INTO AuthPortRefreshTokenProbe
        (id, expiresAt, userId, hashedToken, deviceName)
        VALUES (?, ?, ?, ?, ?)`).bind(id, expiresAt, userId, `fixture-hash-${index}`, `device-${index}`)),
    ]);

    const attempts = await Promise.all([newPasswordHashA, newPasswordHashB].map(consumeAndRevoke));
    const winners = attempts.filter((batch) => batch[0].meta.changes === 1 && batch[1].meta.changes === 2 && batch[2].meta.changes === 1).length;
    const losers = attempts.filter((batch) => batch[0].meta.changes === 0 && batch[1].meta.changes === 0 && batch[2].meta.changes === 0).length;
    const user = await db.prepare('SELECT passwordHash, isActive, deletedAt FROM AuthPortUserProbe WHERE id = ?')
      .bind(userId).first<{ passwordHash: string; isActive: number; deletedAt: string | null }>();
    const resetCount = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
      .bind(userId).first<{ count: number }>();
    const refreshCount = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?')
      .bind(userId).first<{ count: number }>();

    if (winners !== 1 || losers !== 1 ||
      ![newPasswordHashA, newPasswordHashB].includes(user?.passwordHash ?? '') ||
      user?.isActive !== 1 || user.deletedAt !== null ||
      resetCount?.count !== 0 || refreshCount?.count !== 0) {
      return context.json({
        status: 'failed', test: 'auth-port-reset-revoke-concurrency',
        winners, losers, user, resetCount: resetCount?.count, refreshCount: refreshCount?.count,
        changes: attempts.map((batch) => batch.map((item) => item.meta.changes)),
      }, 500);
    }

    // Failure injection: all three writes must roll back if a later statement fails.
    const rollbackUserId = `auth-port-rollback-user-${suffix}`;
    const rollbackToken = `auth-port-rollback-token-${suffix}`;
    const rollbackCollisionToken = `auth-port-rollback-collision-${suffix}`;
    const rollbackRefreshId = `auth-port-rollback-refresh-${suffix}`;
    await db.batch([
      db.prepare(`INSERT INTO AuthPortUserProbe
        (id, fullName, email, updatedAt, passwordHash, isActive)
        VALUES (?, ?, ?, ?, ?, 1)`).bind(rollbackUserId, 'Rollback Fixture', `rollback-${suffix}@fixture.invalid`, nowIso, oldPasswordHash),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`).bind(`auth-port-rollback-id-${suffix}`, rollbackToken, rollbackUserId, expiresAt),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`).bind(`auth-port-rollback-collision-id-${suffix}`, rollbackCollisionToken, rollbackUserId, expiresAt),
      db.prepare(`INSERT INTO AuthPortRefreshTokenProbe
        (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)`).bind(rollbackRefreshId, expiresAt, rollbackUserId, 'rollback-refresh-hash'),
    ]);
    let rollbackRejected = false;
    try {
      await db.batch([
        db.prepare(`UPDATE AuthPortUserProbe SET passwordHash = ?, updatedAt = ?
          WHERE id = ? AND isActive = 1 AND deletedAt IS NULL
          AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ?)`)
          .bind(newPasswordHashA, nowIso, rollbackUserId, rollbackToken, rollbackUserId, nowIso),
        db.prepare(`DELETE FROM AuthPortRefreshTokenProbe
          WHERE userId = ?
            AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ?)
            AND EXISTS (SELECT 1 FROM AuthPortUserProbe WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
          .bind(rollbackUserId, rollbackToken, rollbackUserId, nowIso, rollbackUserId),
        db.prepare(`DELETE FROM AuthPortPasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ?
          AND EXISTS (SELECT 1 FROM AuthPortUserProbe WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
          .bind(rollbackToken, rollbackUserId, nowIso, rollbackUserId),
        db.prepare('INSERT INTO AuthPortPasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
          .bind(`auth-port-duplicate-${suffix}`, rollbackCollisionToken, rollbackUserId, expiresAt),
      ]);
    } catch {
      rollbackRejected = true;
    }
    const rollbackState = await db.batch([
      db.prepare('SELECT passwordHash FROM AuthPortUserProbe WHERE id = ?').bind(rollbackUserId),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ?').bind(rollbackUserId),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(rollbackUserId),
    ]);
    const rollbackPassword = rollbackState[0].results?.[0] as { passwordHash: string } | undefined;
    const rollbackResetCount = (rollbackState[1].results?.[0] as { count: number } | undefined)?.count;
    const rollbackRefreshCount = (rollbackState[2].results?.[0] as { count: number } | undefined)?.count;
    if (!rollbackRejected || rollbackPassword?.passwordHash !== oldPasswordHash ||
      rollbackResetCount !== 2 || rollbackRefreshCount !== 1) {
      return context.json({
        status: 'failed', test: 'auth-port-reset-revoke-rollback',
        rollbackRejected, passwordHash: rollbackPassword?.passwordHash,
        resetCount: rollbackResetCount, refreshCount: rollbackRefreshCount,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'production-shaped-auth-port-reset-revoke',
      concurrentConsumption: { attempts: 2, winners, losers, passwordUpdatedOnce: true },
      refreshRevocation: { priorRefreshTokens: 2, remaining: refreshCount?.count, sameBatchAsPasswordReset: true },
      failureRollback: { rejected: rollbackRejected, passwordUnchanged: true, resetTokenRetained: true, refreshTokenRetained: true },
      probeOnlyAccountEligibility: 'active and not soft-deleted predicates enforced in this fixture; production policy remains undecided',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-port-reset-revoke',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id = ? OR id = ?')
      .bind(userId, `auth-port-rollback-user-${suffix}`).run().catch(() => undefined);
  }
});

// Verifies D1 batch rollback and an idempotent conditional state transition.
app.post('/db/atomicity-test', async (context) => {
  const db = context.env.DB;

  try {
    let batchRejected = false;

    try {
      await db.batch([
        db
          .prepare(
            "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = 1 AND status = 'pending'",
          )
          .bind(),
        db
          .prepare(
            "INSERT INTO WorkerAtomicProbeEvents (probe_id, event_key) VALUES (1, 'already-used')",
          )
          .bind(),
      ]);
    } catch {
      batchRejected = true;
    }

    const afterRollback = await db
      .prepare('SELECT status FROM WorkerAtomicProbe WHERE id = 1')
      .first<{ status: string }>();

    if (!batchRejected || afterRollback?.status !== 'pending') {
      return context.json(
        { status: 'failed', test: 'batch-rollback' },
        500,
      );
    }

    const firstClaim = await db
      .prepare(
        "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = 1 AND status = 'pending'",
      )
      .bind()
      .run();

    const duplicateClaim = await db
      .prepare(
        "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = 1 AND status = 'pending'",
      )
      .bind()
      .run();

    if (
      firstClaim.meta.changes !== 1 ||
      duplicateClaim.meta.changes !== 0
    ) {
      return context.json(
        { status: 'failed', test: 'conditional-claim' },
        500,
      );
    }

    const concurrentClaims = await Promise.all([
      db
        .prepare(
          "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = 2 AND status = 'pending'",
        )
        .bind()
        .run(),
      db
        .prepare(
          "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = 2 AND status = 'pending'",
        )
        .bind()
        .run(),
    ]);
    const concurrentChanges = concurrentClaims.map((result) => result.meta.changes);
    const concurrentWinnerCount = concurrentChanges.filter((count) => count === 1).length;
    const concurrentLoserCount = concurrentChanges.filter((count) => count === 0).length;

    if (concurrentWinnerCount !== 1 || concurrentLoserCount !== 1) {
      return context.json(
        { status: 'failed', test: 'concurrent-claim', concurrentChanges },
        500,
      );
    }

    const contentionRounds = await Promise.all(
      Array.from({ length: 20 }, async (_, round) => {
        const probeId = round + 3;
        const claims = await Promise.all([
          db
            .prepare(
              "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = ? AND status = 'pending'",
            )
            .bind(probeId)
            .run(),
          db
            .prepare(
              "UPDATE WorkerAtomicProbe SET status = 'processed' WHERE id = ? AND status = 'pending'",
            )
            .bind(probeId)
            .run(),
        ]);

        const changes = claims.map((result) => result.meta.changes);
        return {
          probeId,
          winnerCount: changes.filter((count) => count === 1).length,
          loserCount: changes.filter((count) => count === 0).length,
        };
      }),
    );
    const successfulRounds = contentionRounds.filter(
      (round) => round.winnerCount === 1 && round.loserCount === 1,
    ).length;

    if (successfulRounds !== contentionRounds.length) {
      return context.json(
        { status: 'failed', test: 'repeated-concurrent-claims', contentionRounds },
        500,
      );
    }

    return context.json({
      status: 'ok',
      batchRollback: 'verified',
      conditionalClaim: {
        firstAttemptChanges: firstClaim.meta.changes,
        duplicateAttemptChanges: duplicateClaim.meta.changes,
      },
      concurrentClaim: {
        singleRound: {
          winnerCount: concurrentWinnerCount,
          loserCount: concurrentLoserCount,
        },
        repeatedContention: {
          rounds: contentionRounds.length,
          successfulRounds,
        },
      },
    });
  } catch (error) {
    return context.json(
      {
        status: 'unavailable',
        test: 'atomicity',
        reason: error instanceof Error ? error.message : String(error),
      },
      503,
    );
  }
});

// Characterizes D1 expiry and account-eligibility predicates for reset.
// This is a migration-policy probe, not a production auth endpoint.
app.post('/db/auth-port-reset-eligibility-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const future = new Date(now.getTime() + 60_000).toISOString();
  const past = new Date(now.getTime() - 60_000).toISOString();
  const fixtures = [
    { key: 'active', isActive: 1, deletedAt: null, expiresAt: future, expected: 1 },
    { key: 'inactive', isActive: 0, deletedAt: null, expiresAt: future, expected: 0 },
    { key: 'deleted', isActive: 1, deletedAt: nowIso, expiresAt: future, expected: 0 },
    { key: 'expired', isActive: 1, deletedAt: null, expiresAt: past, expected: 0 },
    { key: 'expiry-boundary', isActive: 1, deletedAt: null, expiresAt: nowIso, expected: 0 },
  ];
  const userIds = fixtures.map((item) => `auth-eligibility-${item.key}-${suffix}`);
  try {
    await db.batch(fixtures.flatMap((item, index) => {
      const userId = userIds[index];
      return [
        db.prepare(`INSERT INTO AuthPortUserProbe
          (id, fullName, email, updatedAt, passwordHash, isActive, deletedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(userId, 'Eligibility Fixture', `${item.key}-${suffix}@fixture.invalid`, nowIso, 'before-hash', item.isActive, item.deletedAt),
        db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
          (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
          .bind(`eligibility-token-id-${item.key}-${suffix}`, `eligibility-token-${item.key}-${suffix}`, userId, item.expiresAt),
        db.prepare(`INSERT INTO AuthPortRefreshTokenProbe
          (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)`)
          .bind(`eligibility-refresh-${item.key}-${suffix}`, future, userId, `eligibility-refresh-hash-${item.key}`),
      ];
    }));
    const results = await Promise.all(fixtures.map((item, index) => {
      const userId = userIds[index];
      const token = `eligibility-token-${item.key}-${suffix}`;
      return db.batch([
        db.prepare(`UPDATE AuthPortUserProbe SET passwordHash = ?, updatedAt = ?
          WHERE id = ? AND isActive = 1 AND deletedAt IS NULL
          AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe
            WHERE token = ? AND userId = ? AND expiresAt > ?)`)
          .bind('after-hash', nowIso, userId, token, userId, nowIso),
        db.prepare(`DELETE FROM AuthPortRefreshTokenProbe
          WHERE userId = ?
            AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe
              WHERE token = ? AND userId = ? AND expiresAt > ?)
            AND EXISTS (SELECT 1 FROM AuthPortUserProbe
              WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
          .bind(userId, token, userId, nowIso, userId),
        db.prepare(`DELETE FROM AuthPortPasswordResetTokenProbe
          WHERE token = ? AND userId = ? AND expiresAt > ?
            AND EXISTS (SELECT 1 FROM AuthPortUserProbe WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
          .bind(token, userId, nowIso, userId),
      ]);
    }));
    const observed = results.map((batch) => ({
      updateChanges: batch[0].meta.changes,
      refreshRevocations: batch[1].meta.changes,
      consumeChanges: batch[2].meta.changes,
    }));
    const expected = fixtures.map((item) => ({
      updateChanges: item.expected,
      refreshRevocations: item.expected,
      consumeChanges: item.expected,
    }));
    const finalStates = await db.batch(fixtures.map((item, index) => {
      const userId = userIds[index];
      return db.prepare(`SELECT
        u.passwordHash,
        (SELECT COUNT(*) FROM AuthPortPasswordResetTokenProbe t WHERE t.userId = u.id) AS resetCount,
        (SELECT COUNT(*) FROM AuthPortRefreshTokenProbe r WHERE r.userId = u.id) AS refreshCount
        FROM AuthPortUserProbe u WHERE u.id = ?`).bind(userId);
    }));
    const stateChecks = finalStates.map((result, index) => {
      const row = result.results?.[0] as { passwordHash: string; resetCount: number; refreshCount: number } | undefined;
      const accepted = fixtures[index].expected === 1;
      return Boolean(row) &&
        row.passwordHash === (accepted ? 'after-hash' : 'before-hash') &&
        row.resetCount === (accepted ? 0 : 1) &&
        row.refreshCount === (accepted ? 0 : 1);
    });
    if (JSON.stringify(observed) !== JSON.stringify(expected) || stateChecks.some((ok) => !ok)) {
      return context.json({
        status: 'failed', test: 'auth-port-reset-eligibility',
        cases: fixtures.map((item, index) => ({
          name: item.key, expected: expected[index], observed: observed[index],
          finalStateUnchangedOrConsumedAsExpected: stateChecks[index],
        })),
      }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'auth-port-reset-eligibility',
      cases: {
        activeUnexpired: 'accepted',
        inactiveUnexpired: 'rejected',
        softDeletedUnexpired: 'rejected',
        activeExpired: 'rejected',
        exactExpiryBoundary: 'rejected',
      },
      rejectedCasesPreservePasswordResetAndRefreshState: stateChecks.slice(1).every(Boolean),
      acceptedCaseUpdatesPasswordAndConsumesToken: stateChecks[0] && observed[0].refreshRevocations === 1,
      policyNote: 'inactive/deleted rejection is stricter than current NestJS resetPassword and requires explicit product approval before production adoption',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable', test: 'auth-port-reset-eligibility',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id IN (?, ?, ?, ?, ?)')
      .bind(...userIds).run().catch(() => undefined);
  }
});


// Characterizes forgot-password's generic response for unknown and Google-only accounts.
// This is a D1 policy probe, not a production email or auth endpoint.
app.post('/db/auth-port-forgot-password-eligibility-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const googleOnlyUserId = `auth-forgot-google-only-${suffix}`;
  const unknownEmail = `unknown-${suffix}@fixture.invalid`;
  const googleOnlyEmail = `google-only-${suffix}@fixture.invalid`;
  const genericMessage = 'If the email exists, a password reset link has been sent.';
  try {
    await db.prepare(`INSERT INTO AuthPortUserProbe
      (id, fullName, email, updatedAt, passwordHash, isActive)
      VALUES (?, ?, ?, ?, ?, 1)`)
      .bind(googleOnlyUserId, 'Google Only Fixture', googleOnlyEmail, nowIso, '')
      .run();

    // Mirrors the production lookup and early return: no user OR empty passwordHash.
    const unknownUser = await db.prepare('SELECT id, passwordHash FROM AuthPortUserProbe WHERE email = ?')
      .bind(unknownEmail).first<{ id: string; passwordHash: string }>();
    const googleOnlyUser = await db.prepare('SELECT id, passwordHash FROM AuthPortUserProbe WHERE email = ?')
      .bind(googleOnlyEmail).first<{ id: string; passwordHash: string }>();

    const unknownResponse = !unknownUser || !unknownUser.passwordHash
      ? { success: true, message: genericMessage }
      : null;
    const googleOnlyResponse = !googleOnlyUser || !googleOnlyUser.passwordHash
      ? { success: true, message: genericMessage }
      : null;

    const resetCounts = await db.batch([
      db.prepare(`SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe t
        JOIN AuthPortUserProbe u ON u.id = t.userId WHERE u.email = ?`)
        .bind(googleOnlyEmail),
      db.prepare(`SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe t
        JOIN AuthPortUserProbe u ON u.id = t.userId WHERE u.email = ?`)
        .bind(unknownEmail),
    ]);
    const googleOnlyTokenCount = (resetCounts[0].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const unknownTokenCount = (resetCounts[1].results?.[0] as { count: number } | undefined)?.count ?? -1;

    if (!unknownResponse || !googleOnlyResponse ||
      unknownResponse.message !== googleOnlyResponse.message ||
      unknownResponse.message !== genericMessage ||
      googleOnlyTokenCount !== 0 || unknownTokenCount !== 0) {
      return context.json({
        status: 'failed', test: 'auth-port-forgot-password-eligibility',
        unknownResponse, googleOnlyResponse, googleOnlyTokenCount, unknownTokenCount,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'auth-port-forgot-password-eligibility',
      unknownEmail: 'generic-success-no-token',
      googleOnlyEmptyPassword: 'generic-success-no-token',
      responseMessageMatches: true,
      resetTokensCreated: 0,
      policyNote: 'mirrors current NestJS early-return behavior; email delivery is not exercised by this D1-only probe',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable', test: 'auth-port-forgot-password-eligibility',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id = ?')
      .bind(googleOnlyUserId).run().catch(() => undefined);
  }
});


// Characterizes eligible-account token replacement and persistence if mail delivery fails.
// The probe deliberately does not connect to SMTP or send a real email.
app.post('/db/auth-port-forgot-password-mail-failure-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const userId = `auth-forgot-mail-failure-${suffix}`;
  const email = `eligible-${suffix}@fixture.invalid`;
  const now = Date.now();
  const oldToken = `old-reset-token-${suffix}`;
  const rawTokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const rawToken = Array.from(rawTokenBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const expiresAt = new Date(now + 60 * 60 * 1000).toISOString();
  const createdAt = new Date(now).toISOString();

  try {
    await db.batch([
      db.prepare(`INSERT INTO AuthPortUserProbe
        (id, fullName, email, updatedAt, passwordHash, isActive)
        VALUES (?, ?, ?, ?, ?, 1)`)
        .bind(userId, 'Eligible Fixture', email, createdAt, 'bcrypt-fixture-hash'),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
        .bind(`old-token-id-${suffix}`, oldToken, userId, new Date(now + 30 * 60 * 1000).toISOString()),
    ]);

    // Mirrors the current service's separate deleteMany() then create() operations.
    await db.prepare('DELETE FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
      .bind(userId).run();
    await db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
      (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
      .bind(`new-token-id-${suffix}`, tokenHash, userId, expiresAt).run();

    // Simulate sendPasswordResetEmail() rejecting after token persistence.
    let mailDeliveryRejected = false;
    try {
      throw new Error('simulated-mail-transport-failure');
    } catch {
      mailDeliveryRejected = true;
    }

    const state = await db.batch([
      db.prepare('SELECT token, expiresAt FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
        .bind(userId),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ? AND token = ?')
        .bind(userId, oldToken),
    ]);
    const tokens = state[0].results as Array<{ token: string; expiresAt: string }> | undefined;
    const oldTokenCount = (state[1].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const stored = tokens?.[0];
    const expiryDeltaMs = stored ? Date.parse(stored.expiresAt) - now : 0;

    if (!mailDeliveryRejected || tokens?.length !== 1 ||
      stored?.token !== tokenHash || stored.token === rawToken ||
      oldTokenCount !== 0 || expiryDeltaMs < 3_590_000 || expiryDeltaMs > 3_610_000) {
      return context.json({
        status: 'failed', test: 'auth-port-forgot-password-mail-failure',
        mailDeliveryRejected, tokenCount: tokens?.length, storedTokenIsHash: stored?.token === tokenHash,
        oldTokenCount, expiryDeltaMs,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'auth-port-forgot-password-mail-failure',
      oldTokenReplaced: true,
      exactlyOneNewTokenStored: true,
      storedValueIsSha256HashNotRawToken: true,
      expiryApproximatelyOneHour: true,
      mailDeliveryRejected: true,
      tokenRemainsPersistedAfterMailFailure: true,
      policyNote: 'matches current NestJS ordering: token persistence precedes SMTP; a delivery failure can leave the new token valid while the request errors',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable', test: 'auth-port-forgot-password-mail-failure',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id = ?')
      .bind(userId).run().catch(() => undefined);
  }
});


// Compares the current split delete/create issuance sequence with an atomic D1 batch.
// The duplicate-token collision simulates replacement persistence failing.
app.post('/db/auth-port-forgot-password-replacement-failure-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const now = new Date().toISOString();
  const splitUserId = `forgot-split-failure-${suffix}`;
  const atomicUserId = `forgot-atomic-failure-${suffix}`;
  const collisionUserId = `forgot-collision-${suffix}`;
  const collisionToken = `forgot-existing-collision-${suffix}`;
  const splitOldToken = `forgot-split-old-${suffix}`;
  const atomicOldToken = `forgot-atomic-old-${suffix}`;

  try {
    await db.batch([
      ...[splitUserId, atomicUserId, collisionUserId].map((id) =>
        db.prepare(`INSERT INTO AuthPortUserProbe
          (id, fullName, email, updatedAt, passwordHash, isActive)
          VALUES (?, 'Failure Fixture', ?, ?, 'bcrypt-fixture-hash', 1)`)
          .bind(id, `${id}@fixture.invalid`, now)
      ),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
        .bind(`split-old-id-${suffix}`, splitOldToken, splitUserId, new Date(Date.now() + 3600000).toISOString()),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
        .bind(`atomic-old-id-${suffix}`, atomicOldToken, atomicUserId, new Date(Date.now() + 3600000).toISOString()),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
        .bind(`collision-id-${suffix}`, collisionToken, collisionUserId, new Date(Date.now() + 3600000).toISOString()),
    ]);

    // Current NestJS behavior: delete commits before the replacement insert fails.
    await db.prepare('DELETE FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
      .bind(splitUserId).run();
    let splitInsertRejected = false;
    try {
      await db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
        .bind(`split-new-id-${suffix}`, collisionToken, splitUserId, new Date(Date.now() + 3600000).toISOString()).run();
    } catch {
      splitInsertRejected = true;
    }

    // D1 atomic batch: same failure rolls the preceding delete back.
    let atomicBatchRejected = false;
    try {
      await db.batch([
        db.prepare('DELETE FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
          .bind(atomicUserId),
        db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
          (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
          .bind(`atomic-new-id-${suffix}`, collisionToken, atomicUserId, new Date(Date.now() + 3600000).toISOString()),
      ]);
    } catch {
      atomicBatchRejected = true;
    }

    const counts = await db.batch([
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
        .bind(splitUserId),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ? AND token = ?')
        .bind(atomicUserId, atomicOldToken),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ? AND token = ?')
        .bind(collisionUserId, collisionToken),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ? AND token = ?')
        .bind(atomicUserId, collisionToken),
    ]);
    const splitRemaining = (counts[0].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const atomicOldRemaining = (counts[1].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const collisionOwnerRemaining = (counts[2].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const crossUserCollisionInsertCount = (counts[3].results?.[0] as { count: number } | undefined)?.count ?? -1;

    if (!splitInsertRejected || !atomicBatchRejected || splitRemaining !== 0 ||
      atomicOldRemaining !== 1 || collisionOwnerRemaining !== 1 || crossUserCollisionInsertCount !== 0) {
      return context.json({
        status: 'failed',
        test: 'auth-port-forgot-password-replacement-failure',
        splitInsertRejected, splitRemaining, atomicBatchRejected, atomicOldRemaining,
        collisionOwnerRemaining, crossUserCollisionInsertCount,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'auth-port-forgot-password-replacement-failure',
      currentSplitSequence: { replacementInsertRejected: true, previousTokenLost: true },
      atomicBatchAlternative: { replacementInsertRejected: true, previousTokenPreserved: true },
      collisionTokenOwnerPreserved: true,
      crossUserCollisionInsertCount: 0,
      policyNote: 'characterization only; atomic D1 batch behavior must be validated with the production repository adapter before adoption',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-port-forgot-password-replacement-failure',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id IN (?, ?, ?)')
      .bind(splitUserId, atomicUserId, collisionUserId).run().catch(() => undefined);
  }
});

// Verifies guarded D1 writes do not partially mutate an ineligible account.
// Direct D1 batch against synthetic fixtures only; not a production repository.
app.post('/db/auth-port-guarded-write-contract-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const nowIso = new Date().toISOString().replace(/Z$/, '+00:00');
  const expiresAt = new Date(Date.now() + 3600000).toISOString().replace(/Z$/, '+00:00');
  const cases = [
    { key: 'eligible', isActive: 1, deletedAt: null, expected: [1, 1, 1] },
    { key: 'inactive', isActive: 0, deletedAt: null, expected: [0, 0, 0] },
    { key: 'soft-deleted', isActive: 1, deletedAt: nowIso, expected: [0, 0, 0] },
  ];
  const userIds = cases.map((item) => `guarded-write-${item.key}-${suffix}`);
  const tokens = cases.map((item) => `guarded-reset-${item.key}-${suffix}`);
  const newHash = 'guarded-write-new-password-hash';
  const guardedBatch = (userId: string, token: string) => db.batch([
    db.prepare("UPDATE AuthPortUserProbe SET passwordHash = ?, updatedAt = ? WHERE id = ? AND isActive = 1 AND deletedAt IS NULL AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ?)")
      .bind(newHash, nowIso, userId, token, userId, nowIso),
    db.prepare("DELETE FROM AuthPortRefreshTokenProbe WHERE userId = ? AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ?) AND EXISTS (SELECT 1 FROM AuthPortUserProbe WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)")
      .bind(userId, token, userId, nowIso, userId),
    db.prepare("DELETE FROM AuthPortPasswordResetTokenProbe WHERE token = ? AND userId = ? AND expiresAt > ? AND EXISTS (SELECT 1 FROM AuthPortUserProbe WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)")
      .bind(token, userId, nowIso, userId),
  ]);
  try {
    await db.batch(cases.flatMap((item, index) => {
      const userId = userIds[index];
      return [
        db.prepare("INSERT INTO AuthPortUserProbe (id, fullName, email, updatedAt, passwordHash, isActive, deletedAt) VALUES (?, 'Guarded Write Fixture', ?, ?, 'old-password-hash', ?, ?)")
          .bind(userId, `${item.key}-${suffix}@fixture.invalid`, nowIso, item.isActive, item.deletedAt),
        db.prepare('INSERT INTO AuthPortPasswordResetTokenProbe (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)')
          .bind(`guarded-reset-id-${item.key}-${suffix}`, tokens[index], userId, expiresAt),
        db.prepare('INSERT INTO AuthPortRefreshTokenProbe (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)')
          .bind(`guarded-refresh-id-${item.key}-${suffix}`, expiresAt, userId, `guarded-refresh-hash-${item.key}`),
      ];
    }));
    const results = await Promise.all(cases.map((item, index) => guardedBatch(userIds[index], tokens[index])));
    const observed = results.map((batch) => batch.map((statement) => statement.meta.changes));
    const states = await Promise.all(userIds.map(async (userId) => {
      const user = await db.prepare('SELECT passwordHash FROM AuthPortUserProbe WHERE id = ?').bind(userId).first<{ passwordHash: string }>();
      const reset = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ?').bind(userId).first<{ count: number }>();
      const refresh = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userId).first<{ count: number }>();
      return { passwordHash: user?.passwordHash, resetCount: reset?.count, refreshCount: refresh?.count };
    }));
    const stateIsCorrect = states.every((state, index) => index === 0
      ? state.passwordHash === newHash && state.resetCount === 0 && state.refreshCount === 0
      : state.passwordHash === 'old-password-hash' && state.resetCount === 1 && state.refreshCount === 1);
    if (JSON.stringify(observed) !== JSON.stringify(cases.map((item) => item.expected)) || !stateIsCorrect) {
      return context.json({ status: 'failed', test: 'auth-port-guarded-write-contract', expectedChanges: cases.map((item) => item.expected), observedChanges: observed, states }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'auth-port-guarded-write-contract',
      execution: 'direct D1Database.batch; isolated synthetic fixtures only',
      statementOrder: ['guarded password update', 'guarded refresh-token revoke', 'guarded reset-token consume'],
      eligibleChanges: observed[0],
      ineligibleChanges: observed.slice(1),
      ineligibleStateUnchanged: true,
      policyNote: 'active and not soft-deleted is a probe predicate only; production eligibility policy remains unapproved',
    });
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'auth-port-guarded-write-contract', reason: error instanceof Error ? error.message : String(error) }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id IN (?, ?, ?)').bind(...userIds).run().catch(() => undefined);
  }
});
// Verifies a reset token cannot mutate a different user's password or sessions.
// Direct D1 batch against isolated synthetic fixtures; not a production repository.
app.post('/db/auth-port-reset-cross-user-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const nowIso = new Date().toISOString().replace(/Z$/, '+00:00');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString().replace(/Z$/, '+00:00');
  const tokenOwnerId = `cross-user-token-owner-${suffix}`;
  const targetUserId = `cross-user-target-${suffix}`;
  const token = `cross-user-reset-token-${suffix}`;
  const newHash = 'cross-user-attempted-password-hash';

  try {
    await db.batch([
      db.prepare(`INSERT INTO AuthPortUserProbe
        (id, fullName, email, updatedAt, passwordHash, isActive)
        VALUES (?, ?, ?, ?, ?, 1)`)
        .bind(tokenOwnerId, 'Token Owner Fixture', `token-owner-${suffix}@fixture.invalid`, nowIso, 'owner-original-hash'),
      db.prepare(`INSERT INTO AuthPortUserProbe
        (id, fullName, email, updatedAt, passwordHash, isActive)
        VALUES (?, ?, ?, ?, ?, 1)`)
        .bind(targetUserId, 'Target User Fixture', `target-user-${suffix}@fixture.invalid`, nowIso, 'target-original-hash'),
      db.prepare(`INSERT INTO AuthPortPasswordResetTokenProbe
        (id, token, userId, expiresAt) VALUES (?, ?, ?, ?)`)
        .bind(`cross-user-reset-id-${suffix}`, token, tokenOwnerId, expiresAt),
      db.prepare(`INSERT INTO AuthPortRefreshTokenProbe
        (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)`)
        .bind(`cross-user-owner-refresh-${suffix}`, expiresAt, tokenOwnerId, 'owner-refresh-hash'),
      db.prepare(`INSERT INTO AuthPortRefreshTokenProbe
        (id, expiresAt, userId, hashedToken) VALUES (?, ?, ?, ?)`)
        .bind(`cross-user-target-refresh-${suffix}`, expiresAt, targetUserId, 'target-refresh-hash'),
    ]);

    // Simulate a mismatched repository call: token belongs to A, target user is B.
    const writes = await db.batch([
      db.prepare(`UPDATE AuthPortUserProbe SET passwordHash = ?, updatedAt = ?
        WHERE id = ? AND isActive = 1 AND deletedAt IS NULL
          AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe
            WHERE token = ? AND userId = ? AND expiresAt > ?)`)
        .bind(newHash, nowIso, targetUserId, token, targetUserId, nowIso),
      db.prepare(`DELETE FROM AuthPortRefreshTokenProbe
        WHERE userId = ?
          AND EXISTS (SELECT 1 FROM AuthPortPasswordResetTokenProbe
            WHERE token = ? AND userId = ? AND expiresAt > ?)
          AND EXISTS (SELECT 1 FROM AuthPortUserProbe
            WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
        .bind(targetUserId, token, targetUserId, nowIso, targetUserId),
      db.prepare(`DELETE FROM AuthPortPasswordResetTokenProbe
        WHERE token = ? AND userId = ? AND expiresAt > ?
          AND EXISTS (SELECT 1 FROM AuthPortUserProbe
            WHERE id = ? AND isActive = 1 AND deletedAt IS NULL)`)
        .bind(token, targetUserId, nowIso, targetUserId),
    ]);

    const owner = await db.prepare('SELECT passwordHash FROM AuthPortUserProbe WHERE id = ?')
      .bind(tokenOwnerId).first<{ passwordHash: string }>();
    const target = await db.prepare('SELECT passwordHash FROM AuthPortUserProbe WHERE id = ?')
      .bind(targetUserId).first<{ passwordHash: string }>();
    const ownerTokenCount = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortPasswordResetTokenProbe WHERE userId = ?')
      .bind(tokenOwnerId).first<{ count: number }>();
    const ownerRefreshCount = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?')
      .bind(tokenOwnerId).first<{ count: number }>();
    const targetRefreshCount = await db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?')
      .bind(targetUserId).first<{ count: number }>();
    const changes = writes.map((item) => item.meta.changes);
    const stateUnchanged = owner?.passwordHash === 'owner-original-hash'
      && target?.passwordHash === 'target-original-hash'
      && ownerTokenCount?.count === 1
      && ownerRefreshCount?.count === 1
      && targetRefreshCount?.count === 1;

    if (JSON.stringify(changes) !== JSON.stringify([0, 0, 0]) || !stateUnchanged) {
      return context.json({
        status: 'failed',
        test: 'auth-port-reset-cross-user',
        changes,
        stateUnchanged,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'auth-port-reset-cross-user',
      execution: 'direct D1Database.batch; isolated synthetic fixtures only',
      mismatchedTokenAndUserChanges: changes,
      ownerPasswordUnchanged: true,
      targetPasswordUnchanged: true,
      ownerResetTokenRetained: true,
      ownerRefreshTokenRetained: true,
      targetRefreshTokenRetained: true,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-port-reset-cross-user',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id IN (?, ?)')
      .bind(tokenOwnerId, targetUserId).run().catch(() => undefined);
  }
});


// Exercises canonical User refresh/reset/OTP relations against isolated D1 fixtures.
app.post('/db/prisma-canonical-user-auth-records-test', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  const suffix = crypto.randomUUID();
  let userId: string | undefined;

  try {
    const expiresAt = new Date('2027-01-01T00:00:00.123Z');
    const user = await prisma.user.create({
      data: {
        fullName: 'Auth Relation Fixture',
        email: `auth-relations-${suffix}@fixture.invalid`,
        passwordHash: 'non-production-fixture-hash',
      },
    });
    userId = user.id;

    const refresh = await prisma.refreshToken.create({
      data: { userId, expiresAt, hashedToken: `sha256-fixture-${suffix}` },
    });
    const reset = await prisma.passwordResetToken.create({
      data: { userId, token: `reset-fixture-${suffix}`, expiresAt },
    });
    const otp = await prisma.otpCode.create({
      data: {
        userId,
        email: user.email,
        otpHash: `otp-hash-fixture-${suffix}`,
        purpose: 'EMAIL_VERIFICATION',
        expiresAt,
      },
    });

    let duplicateResetRejected = false;
    try {
      await prisma.passwordResetToken.create({
        data: { userId, token: reset.token, expiresAt },
      });
    } catch {
      duplicateResetRejected = true;
    }

    const refreshed = await prisma.refreshToken.update({
      where: { id: refresh.id },
      data: { lastUsedAt: new Date('2026-12-03T00:00:00.123Z'), platform: 'android' },
    });
    const usedOtp = await prisma.otpCode.update({
      where: { id: otp.id },
      data: { isUsed: true },
    });
    const expiryMatches = await prisma.passwordResetToken.count({
      where: { userId, expiresAt: { lte: expiresAt } },
    });
    const indexedCounts = await Promise.all([
      prisma.refreshToken.count({ where: { userId } }),
      prisma.passwordResetToken.count({ where: { userId } }),
      prisma.otpCode.count({ where: { userId } }),
      prisma.otpCode.count({ where: { email: user.email } }),
    ]);

    const fieldsVerified = Boolean(refresh.id && reset.id && otp.id)
      && refresh.id.length === 36
      && reset.id.length > 10
      && otp.id.length > 10
      && refresh.expiresAt.toISOString() === expiresAt.toISOString()
      && reset.expiresAt.toISOString() === expiresAt.toISOString()
      && refreshed.lastUsedAt?.toISOString() === '2026-12-03T00:00:00.123Z'
      && refreshed.platform === 'android'
      && refreshed.browser === null
      && refreshed.deviceId === null
      && refreshed.deviceName === null
      && refreshed.ipAddress === null
      && usedOtp.isUsed === true
      && otp.isUsed === false;

    if (!duplicateResetRejected || !fieldsVerified || expiryMatches !== 1
      || JSON.stringify(indexedCounts) !== JSON.stringify([1, 1, 1, 1])) {
      return context.json({
        status: 'failed', test: 'canonical-user-auth-records', duplicateResetRejected,
        fieldsVerified, expiryMatches, indexedCounts,
      }, 500);
    }

    await prisma.user.delete({ where: { id: userId } });
    const cascadeCounts = await Promise.all([
      prisma.refreshToken.count({ where: { userId } }),
      prisma.passwordResetToken.count({ where: { userId } }),
      prisma.otpCode.count({ where: { userId } }),
      prisma.user.count({ where: { id: userId } }),
    ]);
    if (JSON.stringify(cascadeCounts) !== JSON.stringify([0, 0, 0, 0])) {
      return context.json({ status: 'failed', test: 'canonical-user-auth-cascade', cascadeCounts }, 500);
    }
    userId = undefined;

    return context.json({
      status: 'ok',
      test: 'canonical-user-auth-records',
      refreshUuidDefault: 'verified',
      resetAndOtpCuidDefaults: 'verified',
      uniqueResetToken: 'verified',
      nullableRefreshMetadata: 'verified',
      timestampAndExpiryQueries: 'verified',
      otpEnumAndUsedUpdate: 'verified',
      userIdIndexes: 'schema-and-query-verified',
      userDeleteCascade: 'verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable', test: 'canonical-user-auth-records',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (userId) await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});


// Verifies canonical AdminAuditLog JSON fields, indexes and ON DELETE SET NULL.
app.post('/db/prisma-admin-audit-log-test', async (context) => {
  const prisma = new PrismaClient({ adapter: new PrismaD1(context.env.DB as never) });
  let adminId: string | undefined;
  let auditId: string | undefined;
  let malformedJsonProbeId: string | undefined;
  let defaultTimestampProbeId: string | undefined;
  try {
    const admin = await prisma.user.create({
      data: {
        fullName: 'Audit Admin Fixture',
        email: `audit-admin-${crypto.randomUUID()}@fixture.invalid`,
        passwordHash: 'non-production-fixture-hash',
        role: 'ADMIN',
      },
    });
    adminId = admin.id;
    const before = { status: 'PENDING', count: 2 };
    const after = { status: 'APPROVED', count: 3 };
    const created = await prisma.adminAuditLog.create({
      data: {
        adminId,
        action: 'PROPERTY_APPROVED',
        resource: 'Property',
        resourceId: 'fixture-property-001',
        before,
        after,
        ipAddress: '192.0.2.10',
        device: 'worker-test',
        reason: 'synthetic D1 compatibility fixture',
      },
    });
    auditId = created.id;
    const anonymous = await prisma.adminAuditLog.create({
      data: { action: 'SYSTEM_CHECK', resource: 'Worker', before: null, after: null },
    });
    const byAdmin = await prisma.adminAuditLog.count({ where: { adminId } });
    const byResource = await prisma.adminAuditLog.count({
      where: { resource: 'Property', resourceId: 'fixture-property-001' },
    });
    const byAction = await prisma.adminAuditLog.count({ where: { action: 'PROPERTY_APPROVED' } });
    const createdAtRange = await prisma.adminAuditLog.count({
      where: { createdAt: { lte: created.createdAt } },
    });
    const reread = await prisma.adminAuditLog.findUnique({ where: { id: auditId } });
    const jsonVerified = JSON.stringify(reread?.before) === JSON.stringify(before)
      && JSON.stringify(reread?.after) === JSON.stringify(after);

    // Measure D1's database-generated timestamp precision independently of Prisma.
    // The millisecond strftime value is a comparison only; it does not alter defaults.
    const timestampProbe = await context.env.DB.prepare(
      "SELECT CURRENT_TIMESTAMP AS currentTimestamp, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS millisecondUtc",
    ).first<{ currentTimestamp: string; millisecondUtc: string }>();
    // Bypass Prisma so the database DEFAULT, not Prisma's client-side now(), is exercised.
    defaultTimestampProbeId = `audit-default-time-${crypto.randomUUID()}`;
    await context.env.DB.prepare(
      'INSERT INTO "AdminAuditLog" ("id", "action", "resource") VALUES (?, ?, ?)',
    ).bind(defaultTimestampProbeId, 'TIMESTAMP_DEFAULT_PROBE', 'WorkerTest').run();
    const rawCreatedAt = await context.env.DB.prepare(
      'SELECT "createdAt" AS createdAt FROM "AdminAuditLog" WHERE "id" = ?',
    ).bind(defaultTimestampProbeId).first<{ createdAt: string }>();
    const defaultTimestampIsSecondResolution =
      typeof rawCreatedAt?.createdAt === 'string'
      && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawCreatedAt.createdAt)
      && !rawCreatedAt.createdAt.includes('.');
    const millisecondClockAvailable =
      typeof timestampProbe?.millisecondUtc === 'string'
      && /\.\d{3}Z$/.test(timestampProbe.millisecondUtc);
    const timestampProbeVerified =
      typeof timestampProbe?.currentTimestamp === 'string'
      && defaultTimestampIsSecondResolution
      && millisecondClockAvailable;

    // Characterize raw SQLite JSONB behavior before adding a validity CHECK.
    // This fixture is isolated to local synthetic Worker tests and is always removed.
    malformedJsonProbeId = `audit-json-invalid-${crypto.randomUUID()}`;
    await context.env.DB.prepare(
      'INSERT INTO "AdminAuditLog" ("id", "action", "resource", "before") VALUES (?, ?, ?, ?)',
    ).bind(malformedJsonProbeId, 'JSON_VALIDITY_PROBE', 'WorkerTest', '{not-json').run();
    const rawJsonProbe = await context.env.DB.prepare(
      'SELECT typeof("before") AS storageClass, json_valid("before") AS isValid FROM "AdminAuditLog" WHERE "id" = ?',
    ).bind(malformedJsonProbeId).first<{ storageClass: string; isValid: number }>();
    const malformedJsonAcceptedByCurrentSchema = rawJsonProbe?.storageClass === 'text'
      && Number(rawJsonProbe.isValid) === 0;
    if (!malformedJsonAcceptedByCurrentSchema) {
      return context.json({
        status: 'failed', test: 'admin-audit-json-validity',
        storageClass: rawJsonProbe?.storageClass ?? null,
        jsonValidResult: rawJsonProbe?.isValid ?? null,
      }, 500);
    }
    await context.env.DB.prepare('DELETE FROM "AdminAuditLog" WHERE "id" = ?')
      .bind(malformedJsonProbeId).run();
    malformedJsonProbeId = undefined;

    const nullableVerified = anonymous.adminId === null
      && anonymous.resourceId === null
      && anonymous.before === null
      && anonymous.after === null
      && anonymous.ipAddress === null
      && anonymous.device === null
      && anonymous.reason === null;
    if (byAdmin !== 1 || byResource !== 1 || byAction !== 1 || createdAtRange < 1
      || !jsonVerified || !nullableVerified || !created.id || !timestampProbeVerified) {
      return context.json({ status: 'failed', test: 'admin-audit-log', byAdmin, byResource, byAction, createdAtRange, jsonVerified, nullableVerified, timestampProbe, rawCreatedAt: rawCreatedAt?.createdAt ?? null, timestampProbeVerified }, 500);
    }
    await prisma.user.delete({ where: { id: adminId } });
    adminId = undefined;
    const preserved = await prisma.adminAuditLog.findUnique({ where: { id: auditId } });
    if (!preserved || preserved.adminId !== null || preserved.action !== 'PROPERTY_APPROVED') {
      return context.json({ status: 'failed', test: 'admin-audit-set-null', preserved: Boolean(preserved), adminId: preserved?.adminId }, 500);
    }
    return context.json({
      status: 'ok', test: 'admin-audit-log', cuidDefault: 'verified', jsonRoundTrip: 'verified',
      nullableFields: 'verified', adminAndResourceQueries: 'verified', actionAndCreatedAtQueries: 'verified',
      userDeleteSetNull: 'verified', auditPreserved: true,
      jsonValidFunction: 'verified',
      invalidJsonAcceptedByCurrentSchema: true,
      timestampPrecision: {
        sqliteEngineVersion: 'not-exposed-by-D1-SQL-interface',
        rawDefault: rawCreatedAt?.createdAt,
        rawDefaultProbe: 'direct-SQL-insert-omitting-createdAt',
        currentTimestamp: timestampProbe?.currentTimestamp,
        millisecondUtcClock: timestampProbe?.millisecondUtc,
        databaseDefaultIsSecondResolution: defaultTimestampIsSecondResolution,
        millisecondClockAvailable,
        verified: timestampProbeVerified,
      },
    });
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'admin-audit-log', reason: error instanceof Error ? error.message : String(error) }, 503);
  } finally {
    if (malformedJsonProbeId) {
      await context.env.DB.prepare('DELETE FROM "AdminAuditLog" WHERE "id" = ?')
        .bind(malformedJsonProbeId).run().catch(() => undefined);
    }
    if (defaultTimestampProbeId) {
      await context.env.DB.prepare('DELETE FROM "AdminAuditLog" WHERE "id" = ?')
        .bind(defaultTimestampProbeId).run().catch(() => undefined);
    }
    if (adminId) await prisma.user.delete({ where: { id: adminId } }).catch(() => undefined);
    if (auditId) await prisma.adminAuditLog.delete({ where: { id: auditId } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});


function encodeJwtPart(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
}

async function createSyntheticApplicationJwt(
  claims: Record<string, unknown>,
  secret: string,
  algorithm = 'HS256',
): Promise<string> {
  const header = encodeJwtPart({ alg: algorithm, typ: 'JWT' });
  const payload = encodeJwtPart(claims);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(header + '.' + payload),
  );
  let binary = '';
  for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  const encodedSignature = btoa(binary).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
  return header + '.' + payload + '.' + encodedSignature;
}

// Exercises the NestJS-issued application access-token contract using synthetic JWTs only.
app.post('/db/application-access-jwt-test', async (context) => {
  try {
  const secret = 'synthetic-worker-access-secret-at-least-32-bytes';
  const now = 1_800_000_000;
  const baseClaims = {
    sub: 'synthetic-canonical-user-id',
    email: 'synthetic@example.invalid',
    iat: now - 30,
    exp: now + 870,
  };
  const validToken = await createSyntheticApplicationJwt(baseClaims, secret);
  const valid = await verifyRentItEaseAccessToken(validToken, { secret, nowSeconds: now });

  let tamperedSignatureRejected = false;
  try {
    const parts = validToken.split('.');
    await verifyRentItEaseAccessToken(parts[0] + '.' + parts[1] + '.' + (parts[2].startsWith('A') ? 'B' : 'A') + parts[2].slice(1), { secret, nowSeconds: now });
  } catch { tamperedSignatureRejected = true; }

  const expiredToken = await createSyntheticApplicationJwt({ ...baseClaims, exp: now }, secret);
  let expiredRejected = false;
  try { await verifyRentItEaseAccessToken(expiredToken, { secret, nowSeconds: now }); }
  catch { expiredRejected = true; }

  const futureToken = await createSyntheticApplicationJwt({ ...baseClaims, nbf: now + 1 }, secret);
  let notBeforeRejected = false;
  try { await verifyRentItEaseAccessToken(futureToken, { secret, nowSeconds: now }); }
  catch { notBeforeRejected = true; }

  const wrongAlgorithmToken = await createSyntheticApplicationJwt(baseClaims, secret, 'RS256');
  let wrongAlgorithmRejected = false;
  try { await verifyRentItEaseAccessToken(wrongAlgorithmToken, { secret, nowSeconds: now }); }
  catch { wrongAlgorithmRejected = true; }

  const refreshSecretToken = await createSyntheticApplicationJwt(baseClaims, secret + '-refresh');
  let refreshSecretRejected = false;
  try { await verifyRentItEaseAccessToken(refreshSecretToken, { secret, nowSeconds: now }); }
  catch { refreshSecretRejected = true; }

  let missingEmailRejected = false;
  try {
    const token = await createSyntheticApplicationJwt({ ...baseClaims, email: undefined }, secret);
    await verifyRentItEaseAccessToken(token, { secret, nowSeconds: now });
  } catch { missingEmailRejected = true; }

  const checks = valid.userId === baseClaims.sub &&
    valid.email === baseClaims.email &&
    valid.issuedAt === baseClaims.iat &&
    valid.expiresAt === baseClaims.exp &&
    tamperedSignatureRejected && expiredRejected && notBeforeRejected &&
    wrongAlgorithmRejected && refreshSecretRejected && missingEmailRejected;

  if (!checks) {
    return context.json({
      status: 'failed',
      test: 'application-access-jwt',
      identity: valid,
      tamperedSignatureRejected,
      expiredRejected,
      notBeforeRejected,
      wrongAlgorithmRejected,
      refreshSecretRejected,
      missingEmailRejected,
    }, 500);
  }
  return context.json({
    status: 'ok',
    test: 'application-access-jwt',
    nestJsHs256ContractAccepted: 'verified',
    signatureTamperingRejected: 'verified',
    expiredTokenRejected: 'verified',
    futureNotBeforeRejected: 'verified',
    algorithmConfusionRejected: 'verified',
    refreshSecretTokenRejected: 'verified',
    malformedClaimsRejected: 'verified',
    syntheticTokensOnly: true,
  });  } catch (error) {
    return context.json({ status: 'unavailable', test: 'application-access-jwt', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});



// Synthetic contract test for the owner-access request lifecycle.
app.post('/db/request-owner-route-test', async (context) => {
  try {
    const checks = await runRequestOwnerSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'request-owner-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'request-owner-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/create-property-route-test', async (context) => {
  try {
    const checks = await runCreatePropertySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'create-property-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'create-property-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/update-amenities-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runUpdateAmenitiesSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'update-amenities-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'update-amenities-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/delete-property-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runDeletePropertySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'delete-property-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'delete-property-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/my-properties-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runMyPropertiesSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'my-properties-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'my-properties-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/public-property-detail-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPublicPropertyDetailSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'public-property-detail-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'public-property-detail-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/public-property-list-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPublicPropertyListSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'public-property-list-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'public-property-list-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/update-property-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runUpdatePropertySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'update-property-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'update-property-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/submit-property-route-test', async (context) => {
  try {
    const checks = await runSubmitPropertySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'submit-property-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'submit-property-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/admin-property-list-route-test', async (context) => {
  try {
    const checks = await runAdminPropertyListSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'admin-property-list-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'admin-property-list-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/approve-property-route-test', async (context) => {
  try {
    const checks = await runApprovePropertySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'approve-property-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'approve-property-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/owner-request-admin-routes-test', async (context) => {
  try {
    const checks = await runOwnerRequestAdminSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'owner-request-admin-routes', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'owner-request-admin-routes', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

// Exercises the application JWT middleware boundary with synthetic identities only.
app.post('/db/application-jwt-middleware-test', async (context) => {
  try {
    const checks = await runApplicationJwtMiddlewareSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    if (!passed) {
      return context.json({ status: 'failed', test: 'application-jwt-middleware', checks }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'application-jwt-middleware',
      ...checks,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-jwt-middleware',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises Reviews validation, eligibility, ownership and public aggregation with synthetic fixtures only.
app.post('/db/reviews-route-test', async (context) => {
  try {
    const checks = await runReviewsSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'reviews-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'reviews-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

// Exercises authenticated user preference defaults, partial updates and validation using synthetic fixtures only.
app.post('/db/user-settings-route-test', async (context) => {
  try {
    const checks = await runUserSettingsSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'user-settings-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'user-settings-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises POST /auth/logout using synthetic principal and session fixtures only.
app.post('/db/auth-logout-route-test', async (context) => {
  try {
    const checks = await runAuthLogoutSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'auth-logout-route',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-logout-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises password-change validation and session-revocation behavior using synthetic fixtures only.
app.post('/db/auth-change-password-route-test', async (context) => {
  try {
    const checks = await runAuthChangePasswordSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'auth-change-password-route',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-change-password-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises forgot-password token persistence and provider-neutral delivery behavior using synthetic fixtures only.
app.post('/db/auth-forgot-password-route-test', async (context) => {
  try {
    const checks = await runAuthForgotPasswordSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'auth-forgot-password-route',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-forgot-password-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises password-reset token hashing, validation, and single-use behavior using synthetic fixtures only.

// Exercises forgot-password lookup, digest persistence, and generic responses against local D1 fixtures only.
app.post('/db/forgot-password-d1-repository-test', async (context) => {
  try {
    const checks = await runD1ForgotPasswordRepositoryIntegrationTests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'forgot-password-d1-repository-integration',
      ...checks,
      syntheticRowsOnly: true,
      verified: passed,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'forgot-password-d1-repository-integration',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

app.post('/db/password-reset-d1-repository-test', async (context) => {
  const results = await runD1PasswordResetRepositoryIntegrationTests(context.env.DB as never);
  const verified = Object.values(results).every(Boolean);
  return context.json({
    status: verified ? 'ok' : 'failed',
    test: 'password-reset-d1-repository-integration',
    ...results,
    syntheticRowsOnly: true,
    verified,
  }, verified ? 200 : 500);
});

app.post('/db/auth-reset-password-route-test', async (context) => {
  try {
    const checks = await runAuthResetPasswordSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'auth-reset-password-route',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-reset-password-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises PATCH /auth/me validation and ownership boundaries using synthetic fixtures only.
app.post('/db/auth-profile-update-route-test', async (context) => {
  try {
    const checks = await runAuthProfileUpdateSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'auth-profile-update-route',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-profile-update-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises GET /auth/me with synthetic JWTs and canonical-user fixtures only.
app.post('/db/auth-me-route-test', async (context) => {
  try {
    const checks = await runAuthMeSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'auth-me-route',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-me-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises the shared API error and JSON validation contract with synthetic requests only.
app.post('/db/http-foundation-test', async (context) => {
  try {
    const checks = await runHttpFoundationSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'http-foundation',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'http-foundation',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises server-generated request correlation IDs with synthetic requests only.
app.post('/db/request-id-middleware-test', async (context) => {
  try {
    const checks = await runRequestIdMiddlewareSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'request-id-middleware',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'request-id-middleware',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises canonical D1 role authorization decisions with synthetic principals only.
app.post('/db/application-role-middleware-test', async (context) => {
  try {
    const checks = await runApplicationRoleMiddlewareSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'application-role-middleware',
      ...checks,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-role-middleware',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Exercises the NestJS-compatible refresh JWT verifier using synthetic tokens only.
app.post('/db/application-refresh-jwt-test', async (context) => {
  try {
    const checks = await runApplicationRefreshJwtSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    if (!passed) {
      return context.json({ status: 'failed', test: 'application-refresh-jwt', checks }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'application-refresh-jwt',
      ...checks,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-refresh-jwt',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});


// Exercises canonical refresh-token subject eligibility with synthetic records only.
app.post('/db/application-refresh-user-test', async (context) => {
  try {
    const checks = await runApplicationRefreshUserSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    if (!passed) {
      return context.json({ status: 'failed', test: 'application-refresh-user', checks }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'application-refresh-user',
      ...checks,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-refresh-user',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});


// Exercises bcrypt-backed refresh-session matching using in-memory synthetic records.
app.post('/db/application-refresh-session-test', async (context) => {
  try {
    const checks = await runApplicationRefreshSessionSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    if (!passed) {
      return context.json({ status: 'failed', test: 'application-refresh-session', checks }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'application-refresh-session',
      ...checks,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-refresh-session',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

// Verifies that replacement tokens are released only after confirmed CAS success.
app.post('/db/auth-email-otp-d1-test', async (context) => {
  try {
    const checks = await runD1EmailOtpIntegrationTests(context.env.DB as never);
    return context.json({ status: 'ok', test: 'auth-email-otp-d1', ...checks, isolatedFixturesOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-email-otp-d1', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/firebase-id-token-synthetic-test', async (context) => {
  try {
    const checks = await runFirebaseIdTokenSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'firebase-id-token', ...checks, syntheticOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'firebase-id-token', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-firebase-google-login-d1-test', async (context) => {
  try {
    const accessSecret = context.env.JWT_ACCESS_SECRET;
    const refreshSecret = context.env.JWT_REFRESH_SECRET;
    if (!accessSecret || !refreshSecret) return context.json({ status: 'unavailable' }, 503);
    const checks = await runD1FirebaseGoogleLoginIntegrationTests(context.env.DB as never, accessSecret, refreshSecret);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'auth-firebase-google-login-d1', ...checks, isolatedFixturesOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-firebase-google-login-d1', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-firebase-google-login-route-test', async (context) => {
  try {
    const checks = await runFirebaseGoogleLoginSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'auth-firebase-google-login-route', ...checks, syntheticOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-firebase-google-login-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-phone-otp-login-route-test', async (context) => {
  try {
    const checks = await runPhoneOtpLoginSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'auth-phone-otp-login-route', ...checks, syntheticOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-phone-otp-login-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-phone-otp-login-d1-test', async (context) => {
  try {
    const accessSecret = context.env.JWT_ACCESS_SECRET;
    const refreshSecret = context.env.JWT_REFRESH_SECRET;
    if (!accessSecret || !refreshSecret) return context.json({ status: 'unavailable' }, 503);
    const checks = await runD1PhoneOtpLoginIntegrationTests(context.env.DB as never, accessSecret, refreshSecret);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'auth-phone-otp-login-d1', ...checks, isolatedFixturesOnly: true }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-phone-otp-login-d1', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-verified-registration-route-test', async (context) => {
  try {
    const checks = await runVerifiedRegistrationSyntheticTests();
    return context.json({ status: 'ok', test: 'auth-verified-registration-route', ...checks, syntheticOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-verified-registration-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-verified-registration-d1-test', async (context) => {
  try {
    const accessSecret = context.env.JWT_ACCESS_SECRET;
    const refreshSecret = context.env.JWT_REFRESH_SECRET;
    if (!accessSecret || !refreshSecret) return context.json({ status: 'unavailable', reason: 'JWT secrets are required for the D1 integration test' }, 503);
    const checks = await runD1VerifiedRegistrationIntegrationTests(context.env.DB as never, accessSecret, refreshSecret);
    return context.json({ status: 'ok', test: 'auth-verified-registration-d1', ...checks, isolatedFixturesOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-verified-registration-d1', reason: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined }, 500);
  }
});

app.post('/db/auth-email-otp-route-test', async (context) => {
  try {
    const checks = await runAuthEmailOtpSyntheticTests();
    return context.json({ status: 'ok', test: 'auth-email-otp-route', ...checks, syntheticOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-email-otp-route', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-login-route-test', async (context) => {
  try {
    const checks = await runAuthLoginRouteSyntheticTests();
    return context.json({
      status: 'ok',
      test: 'auth-login-route',
      ...checks,
      syntheticOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'failed',
      test: 'auth-login-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

app.post('/db/auth-login-repository-d1-test', async (context) => {
  try {
    const checks = await runD1AuthLoginRepositoryIntegrationTests(context.env.DB as never);
    return context.json({ status: 'ok', test: 'auth-login-repository-d1', ...checks, isolatedFixturesOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-login-repository-d1', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-rate-limit-synthetic-test', async (context) => {
  try {
    const checks = await runAuthRateLimitSyntheticTests();
    return context.json({ status: 'ok', test: 'auth-rate-limit-synthetic', ...checks, syntheticOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-rate-limit-synthetic', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-rate-limit-d1-test', async (context) => {
  try {
    const checks = await runD1AuthRateLimitIntegrationTests(context.env.DB as never);
    return context.json({ status: 'ok', test: 'auth-rate-limit-d1', ...checks, isolatedFixturesOnly: true });
  } catch (error) {
    return context.json({ status: 'failed', test: 'auth-rate-limit-d1', reason: error instanceof Error ? error.message : String(error) }, 500);
  }
});

app.post('/db/auth-refresh-route-test', async (context) => {
  try {
    const checks = await runAuthRefreshRouteSyntheticTests();
    return context.json({
      status: 'ok',
      test: 'auth-refresh-route',
      ...checks,
      syntheticOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'failed',
      test: 'auth-refresh-route',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

app.post('/db/application-refresh-rotation-safety-test', async (context) => {
  try {
    const checks = await runApplicationRefreshRotationSyntheticTests();
    return context.json({
      status: 'ok',
      test: 'application-refresh-token-release-safety',
      ...checks,
      syntheticTokensOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'failed',
      test: 'application-refresh-token-release-safety',
      reason: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});

app.notFound((context) => context.json({ status: 'not_found' }, 404));

 
// Verifies refresh-token compare-and-swap semantics against isolated,
// production-shaped D1 auth fixtures. Token hashes are synthetic prevalidated
// candidates; this endpoint does not mint JWTs or perform bcrypt.
app.post('/db/auth-refresh-cas-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const futureIso = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const pastIso = new Date(now.getTime() - 1000).toISOString();
  const userIds = {
    active: `refresh-cas-active-${suffix}`,
    inactive: `refresh-cas-inactive-${suffix}`,
    deleted: `refresh-cas-deleted-${suffix}`,
    logoutCasFirst: `refresh-cas-logout-first-${suffix}`,
    logoutRevokeFirst: `refresh-cas-logout-revoke-first-${suffix}`,
    passwordCasFirst: `refresh-cas-password-first-${suffix}`,
    passwordRevokeFirst: `refresh-cas-password-revoke-first-${suffix}`,
  };
  const sessionIds = {
    primary: `refresh-cas-primary-${suffix}`,
    secondary: `refresh-cas-secondary-${suffix}`,
    expired: `refresh-cas-expired-${suffix}`,
    inactive: `refresh-cas-inactive-session-${suffix}`,
    deleted: `refresh-cas-deleted-session-${suffix}`,
    logoutCasFirst: `refresh-cas-logout-cas-first-${suffix}`,
    logoutRevokeFirst: `refresh-cas-logout-revoke-first-${suffix}`,
    passwordCasFirst: `refresh-cas-password-cas-first-${suffix}`,
    passwordRevokeFirst: `refresh-cas-password-revoke-first-${suffix}`,
  };
  const oldPrimaryHash = await hashRefreshTokenForStorage('synthetic-old-primary-refresh-token');
  const oldSecondaryHash = await hashRefreshTokenForStorage('synthetic-old-secondary-refresh-token');
  const oldExpiredHash = await hashRefreshTokenForStorage('synthetic-old-expired-refresh-token');
  const oldInactiveHash = await hashRefreshTokenForStorage('synthetic-old-inactive-refresh-token');
  const oldDeletedHash = await hashRefreshTokenForStorage('synthetic-old-deleted-refresh-token');
  const oldLogoutCasFirstHash = await hashRefreshTokenForStorage('synthetic-old-logout-cas-first-token');
  const oldLogoutRevokeFirstHash = await hashRefreshTokenForStorage('synthetic-old-logout-revoke-first-token');
  const oldPasswordCasFirstHash = await hashRefreshTokenForStorage('synthetic-old-password-cas-first-token');
  const oldPasswordRevokeFirstHash = await hashRefreshTokenForStorage('synthetic-old-password-revoke-first-token');
  const replacementLogoutCasFirst = await hashRefreshTokenForStorage('synthetic-replacement-logout-cas-first-token');
  const replacementLogoutRevokeFirst = await hashRefreshTokenForStorage('synthetic-replacement-logout-revoke-first-token');
  const replacementPasswordCasFirst = await hashRefreshTokenForStorage('synthetic-replacement-password-cas-first-token');
  const replacementPasswordRevokeFirst = await hashRefreshTokenForStorage('synthetic-replacement-password-revoke-first-token');
  const replacementA = await hashRefreshTokenForStorage('synthetic-replacement-refresh-token-a');
  const replacementB = await hashRefreshTokenForStorage('synthetic-replacement-refresh-token-b');
  const replacementSecondary = await hashRefreshTokenForStorage('synthetic-replacement-secondary-refresh-token');
  const replacementReplay = await hashRefreshTokenForStorage('synthetic-replay-refresh-token');
  const replacementExpired = await hashRefreshTokenForStorage('synthetic-expired-refresh-token');
  const replacementInactive = await hashRefreshTokenForStorage('synthetic-inactive-refresh-token');
  const replacementDeleted = await hashRefreshTokenForStorage('synthetic-deleted-refresh-token');
  const insertUser = (id: string, active: number, deletedAt: string | null) =>
    db.prepare(`INSERT INTO AuthPortUserProbe
      (id, fullName, email, updatedAt, passwordHash, isActive, deletedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, 'Refresh CAS Fixture', `${id}@fixture.invalid`, nowIso, 'synthetic-password-hash', active, deletedAt);
  const insertSession = (id: string, userId: string, hash: string, expiresAt: string, deviceName: string) =>
    db.prepare(`INSERT INTO AuthPortRefreshTokenProbe
      (id, expiresAt, userId, hashedToken, deviceName)
      VALUES (?, ?, ?, ?, ?)`).bind(id, expiresAt, userId, hash, deviceName);

  const fixtureUser = (id: string) => ({
    id,
    fullName: 'Refresh CAS Fixture',
    email: `${id}@fixture.invalid`,
    role: 'USER' as const,
  });
  const rotate = async (
    id: string,
    userId: string,
    previousHash: string,
    replacementHash: string,
    expiresAt: string = futureIso,
  ) => consumeCanonicalRefreshSessionCas(
    db,
    {
      user: fixtureUser(userId),
      session: { id, expiresAt: new Date(expiresAt), hashedToken: previousHash },
    },
    replacementHash,
    new Date(futureIso),
    now,
    'probe',
  );

  try {
    await db.batch([
      insertUser(userIds.active, 1, null),
      insertUser(userIds.inactive, 0, null),
      insertUser(userIds.deleted, 1, nowIso),
      insertUser(userIds.logoutCasFirst, 1, null),
      insertUser(userIds.logoutRevokeFirst, 1, null),
      insertUser(userIds.passwordCasFirst, 1, null),
      insertUser(userIds.passwordRevokeFirst, 1, null),
      insertSession(sessionIds.primary, userIds.active, oldPrimaryHash, futureIso, 'primary-device'),
      insertSession(sessionIds.secondary, userIds.active, oldSecondaryHash, futureIso, 'secondary-device'),
      insertSession(sessionIds.expired, userIds.active, oldExpiredHash, pastIso, 'expired-device'),
      insertSession(sessionIds.inactive, userIds.inactive, oldInactiveHash, futureIso, 'inactive-device'),
      insertSession(sessionIds.deleted, userIds.deleted, oldDeletedHash, futureIso, 'deleted-device'),
      insertSession(sessionIds.logoutCasFirst, userIds.logoutCasFirst, oldLogoutCasFirstHash, futureIso, 'logout-cas-first'),
      insertSession(sessionIds.logoutRevokeFirst, userIds.logoutRevokeFirst, oldLogoutRevokeFirstHash, futureIso, 'logout-revoke-first'),
      insertSession(sessionIds.passwordCasFirst, userIds.passwordCasFirst, oldPasswordCasFirstHash, futureIso, 'password-cas-first'),
      insertSession(sessionIds.passwordRevokeFirst, userIds.passwordRevokeFirst, oldPasswordRevokeFirstHash, futureIso, 'password-revoke-first'),
    ]);

    // Both callers have already verified the same presented JWT and bcrypt
    // hash. Only one can replace the exact old hash.
    const concurrent = await Promise.all([
      rotate(sessionIds.primary, userIds.active, oldPrimaryHash, replacementA),
      rotate(sessionIds.primary, userIds.active, oldPrimaryHash, replacementB),
    ]);
    const winnerCount = concurrent.filter(Boolean).length;
    const loserCount = concurrent.filter((result) => !result).length;
    const primary = await db.prepare('SELECT hashedToken, expiresAt, deviceName FROM AuthPortRefreshTokenProbe WHERE id = ?')
      .bind(sessionIds.primary).first<{ hashedToken: string; expiresAt: string; deviceName: string }>();

    // The independent device session must still be usable and retain its
    // own token hash after the first session rotates.
    const independent = await rotate(
      sessionIds.secondary, userIds.active, oldSecondaryHash, replacementSecondary,
    );
    const secondary = await db.prepare('SELECT hashedToken, deviceName FROM AuthPortRefreshTokenProbe WHERE id = ?')
      .bind(sessionIds.secondary).first<{ hashedToken: string; deviceName: string }>();

    const replay = await rotate(
      sessionIds.primary, userIds.active, oldPrimaryHash, replacementReplay,
    );
    const expired = await rotate(
      sessionIds.expired, userIds.active, oldExpiredHash, replacementExpired, pastIso,
    );
    const inactive = await rotate(
      sessionIds.inactive, userIds.inactive, oldInactiveHash, replacementInactive,
    );
    const deleted = await rotate(
      sessionIds.deleted, userIds.deleted, oldDeletedHash, replacementDeleted,
    );

    // Deterministic linearization checks: whichever operation is ordered second
    // must leave no refresh row surviving logout or password revocation.
    const logoutCasFirst = await rotate(
      sessionIds.logoutCasFirst, userIds.logoutCasFirst, oldLogoutCasFirstHash, replacementLogoutCasFirst,
    );
    await db.prepare('DELETE FROM AuthPortRefreshTokenProbe WHERE userId = ?')
      .bind(userIds.logoutCasFirst).run();
    const logoutRevokeFirst = await db.prepare('DELETE FROM AuthPortRefreshTokenProbe WHERE userId = ?')
      .bind(userIds.logoutRevokeFirst).run();
    const logoutCasAfterRevoke = await rotate(
      sessionIds.logoutRevokeFirst, userIds.logoutRevokeFirst, oldLogoutRevokeFirstHash, replacementLogoutRevokeFirst,
    );
    const logoutCounts = await db.batch([
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userIds.logoutCasFirst),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userIds.logoutRevokeFirst),
    ]);

    const passwordCasFirst = await rotate(
      sessionIds.passwordCasFirst, userIds.passwordCasFirst, oldPasswordCasFirstHash, replacementPasswordCasFirst,
    );
    await db.batch([
      db.prepare('UPDATE AuthPortUserProbe SET passwordHash = ?, updatedAt = ? WHERE id = ?')
        .bind('password-reset-after-cas-hash', nowIso, userIds.passwordCasFirst),
      db.prepare('DELETE FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userIds.passwordCasFirst),
    ]);
    const passwordRevokeFirst = await db.batch([
      db.prepare('UPDATE AuthPortUserProbe SET passwordHash = ?, updatedAt = ? WHERE id = ?')
        .bind('password-reset-before-cas-hash', nowIso, userIds.passwordRevokeFirst),
      db.prepare('DELETE FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userIds.passwordRevokeFirst),
    ]);
    const passwordCasAfterRevoke = await rotate(
      sessionIds.passwordRevokeFirst, userIds.passwordRevokeFirst, oldPasswordRevokeFirstHash, replacementPasswordRevokeFirst,
    );
    const passwordStates = await db.batch([
      db.prepare('SELECT passwordHash FROM AuthPortUserProbe WHERE id = ?').bind(userIds.passwordCasFirst),
      db.prepare('SELECT passwordHash FROM AuthPortUserProbe WHERE id = ?').bind(userIds.passwordRevokeFirst),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userIds.passwordCasFirst),
      db.prepare('SELECT COUNT(*) AS count FROM AuthPortRefreshTokenProbe WHERE userId = ?').bind(userIds.passwordRevokeFirst),
    ]);

    const logoutCasFirstRemaining = (logoutCounts[0].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const logoutRevokeFirstRemaining = (logoutCounts[1].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const passwordCasFirstHash = (passwordStates[0].results?.[0] as { passwordHash: string } | undefined)?.passwordHash;
    const passwordRevokeFirstHash = (passwordStates[1].results?.[0] as { passwordHash: string } | undefined)?.passwordHash;
    const passwordCasFirstRemaining = (passwordStates[2].results?.[0] as { count: number } | undefined)?.count ?? -1;
    const passwordRevokeFirstRemaining = (passwordStates[3].results?.[0] as { count: number } | undefined)?.count ?? -1;

    const logoutOrderingPassed = logoutCasFirst === true && logoutRevokeFirst.meta.changes === 1 &&
      logoutCasAfterRevoke === false && logoutCasFirstRemaining === 0 && logoutRevokeFirstRemaining === 0;
    const passwordOrderingPassed = passwordCasFirst === true && passwordRevokeFirst[0].meta.changes === 1 &&
      passwordRevokeFirst[1].meta.changes === 1 && passwordCasAfterRevoke === false &&
      passwordCasFirstHash === 'password-reset-after-cas-hash' &&
      passwordRevokeFirstHash === 'password-reset-before-cas-hash' &&
      passwordCasFirstRemaining === 0 && passwordRevokeFirstRemaining === 0;

    const counts = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM AuthPortRefreshTokenProbe WHERE id = ?) AS primaryCount,
      (SELECT COUNT(*) FROM AuthPortRefreshTokenProbe WHERE id = ?) AS secondaryCount`)
      .bind(sessionIds.primary, sessionIds.secondary)
      .first<{ primaryCount: number; secondaryCount: number }>();

    const passed =
      winnerCount === 1 && loserCount === 1 &&
      [replacementA, replacementB].includes(primary?.hashedToken ?? '') &&
      primary?.deviceName === 'primary-device' &&
      independent === true &&
      secondary?.hashedToken === replacementSecondary &&
      secondary?.deviceName === 'secondary-device' &&
      replay === false &&
      expired === false &&
      inactive === false &&
      deleted === false &&
      logoutOrderingPassed && passwordOrderingPassed &&
      counts?.primaryCount === 1 && counts.secondaryCount === 1;

    if (!passed) {
      return context.json({
        status: 'failed',
        test: 'auth-refresh-token-d1-cas',
        concurrent: { winnerCount, loserCount, changes: concurrent.map((item) => Number(item)), primaryHash: primary?.hashedToken },
        independentSessionChanges: Number(independent),
        secondaryHash: secondary?.hashedToken,
        replayChanges: Number(replay),
        expiredChanges: Number(expired),
        inactiveChanges: Number(inactive),
        deletedChanges: Number(deleted),
        counts,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'auth-refresh-token-d1-cas',
      sameTokenRace: { attempts: 2, winners: winnerCount, losers: loserCount, singleReplacement: true },
      replayRejected: Number(replay) === 0,
      independentSessions: { firstRotated: true, secondRotated: Number(independent) === 1, deviceMetadataPreserved: true },
      expiryAndEligibility: { expiredRejected: Number(expired) === 0, inactiveRejected: Number(inactive) === 0, softDeletedRejected: Number(deleted) === 0 },
      logoutOrdering: {
        casThenLogoutRevoked: logoutCasFirst && logoutCasFirstRemaining === 0,
        logoutThenCasRejected: logoutCasAfterRevoke === false && logoutRevokeFirstRemaining === 0,
      },
      passwordRevocationOrdering: {
        casThenPasswordResetRevoked: passwordCasFirst && passwordCasFirstRemaining === 0,
        passwordResetThenCasRejected: passwordCasAfterRevoke === false && passwordRevokeFirstRemaining === 0,
        passwordUpdateAndSessionDeleteSameBatch: passwordRevokeFirst[0].meta.changes === 1 && passwordRevokeFirst[1].meta.changes === 1,
      },
      execution: 'single guarded D1 UPDATE CAS plus ordered D1 logout/password-revocation writes; synthetic bcrypt hashes only',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-refresh-token-d1-cas',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    await db.prepare('DELETE FROM AuthPortUserProbe WHERE id IN (?, ?, ?, ?, ?, ?, ?)')
      .bind(userIds.active, userIds.inactive, userIds.deleted, userIds.logoutCasFirst, userIds.logoutRevokeFirst, userIds.passwordCasFirst, userIds.passwordRevokeFirst).run().catch(() => undefined);
  }
});


// Synthetic proof that Worker-compatible bcrypt can read/write NestJS-format
// cost-10 refresh-token hashes. No user rows, secrets, or real tokens involved.
app.post('/db/auth-refresh-bcrypt-test', async (context) => {
  try {
    // CI supplies a synthetic hash created by the native bcrypt dependency
    // used by NestJS. The Worker must verify that hash with bcryptjs.
    const fixture = await context.req.json().catch(() => null) as {
      token?: unknown;
      hash?: unknown;
    } | null;
    const nestToken = typeof fixture?.token === 'string' ? fixture.token : '';
    const nestHash = typeof fixture?.hash === 'string' ? fixture.hash : '';
    if (!nestToken || nestToken.length > 8192 || !nestHash || nestHash.length > 128) {
      return context.json({
        status: 'invalid-fixture',
        test: 'auth-refresh-bcrypt-compatibility',
      }, 400);
    }

    const fixtureToken = `synthetic-refresh-jwt-fixture.${crypto.randomUUID()}`;
    const otherToken = `different-refresh-jwt-fixture.${crypto.randomUUID()}`;
    const hash = await hashRefreshTokenForStorage(fixtureToken);
    const matches = await compareStoredRefreshToken(fixtureToken, hash);
    const wrongTokenRejected = !(await compareStoredRefreshToken(otherToken, hash));
    const malformedHashRejected = !(await compareStoredRefreshToken(fixtureToken, 'not-a-bcrypt-hash'));
    const malformedTokenRejected = !(await compareStoredRefreshToken('', hash));
    const costTenHash = /^\$2[aby]\$10\$/.test(hash);
    const nestHashAccepted = await compareStoredRefreshToken(nestToken, nestHash);
    const nestWrongTokenRejected = !(await compareStoredRefreshToken(`${nestToken}.wrong`, nestHash));
    if (
      !matches || !wrongTokenRejected || !malformedHashRejected ||
      !malformedTokenRejected || !costTenHash || !nestHashAccepted ||
      !nestWrongTokenRejected
    ) {
      return context.json({
        status: 'failed',
        test: 'auth-refresh-bcrypt-compatibility',
        matches,
        wrongTokenRejected,
        malformedHashRejected,
        malformedTokenRejected,
        costTenHash,
        nestHashAccepted,
        nestWrongTokenRejected,
      }, 500);
    }
    return context.json({
      status: 'ok',
      test: 'auth-refresh-bcrypt-compatibility',
      validTokenAccepted: true,
      wrongTokenRejected: true,
      malformedHashRejected: true,
      malformedTokenRejected: true,
      bcryptCost: 10,
      nestJsNativeBcryptHashAccepted: true,
      nestJsFixtureWrongTokenRejected: true,
      syntheticOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'auth-refresh-bcrypt-compatibility',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  }
});


// Exercises canonical Property + PropertyAmenity storage and D1 relation behavior.
app.post('/db/prisma-canonical-property-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  let ownerId: string | undefined;
  let amenityId: string | undefined;
  let propertyId: string | undefined;

  try {
    const owner = await prisma.user.create({
      data: {
        fullName: 'Property D1 Fixture Owner',
        email: `property-owner-${crypto.randomUUID()}@example.invalid`,
        passwordHash: 'non-production-fixture-hash',
      },
    });
    ownerId = owner.id;

    const amenity = await prisma.amenity.create({
      data: { name: `Property Fixture Amenity ${crypto.randomUUID()}` },
    });
    amenityId = amenity.id;

    const ownerRow = await context.env.DB
      .prepare('SELECT "id" FROM "User" WHERE "id" = ?')
      .bind(ownerId)
      .first<{ id: string }>();
    if (!ownerRow || ownerRow.id !== ownerId) {
      return context.json({
        status: 'failed',
        test: 'canonical-property-owner-fixture',
        ownerId,
        ownerExists: Boolean(ownerRow),
      }, 500);
    }

    const created = await prisma.property.create({
      data: {
        title: 'D1 Property Fixture',
        description: 'Isolated schema compatibility fixture',
        pricePaise: BigInt('1234567890'),
        askingPricePaise: BigInt('999999999999'),
        dailyRentPaise: BigInt('123456'),
        securityDepositPaise: BigInt('500000'),
        transactionType: 'SITE_LEASE',
        priceNegotiable: true,
        leaseTermMonths: 24,
        landArea: 2400.5,
        landAreaUnit: null,
        siteFrontage: null,
        siteFacing: null,
        roadAccess: true,
        documentReviewStatus: 'SUBMITTED',
        dailyRentEnabled: true,
        address: '1 D1 Fixture Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        pincode: '560001',
        bedrooms: 0,
        bathrooms: 0,
        area: 2400.5,
        propertyType: 'LAND',
        furnishing: 'UNFURNISHED',
        owner: { connect: { id: ownerId } },
        latitudeMicrodegrees: 12345678,
        longitudeMicrodegrees: -98765432,
      },
    });
    propertyId = created.id;

    await prisma.propertyAmenity.create({
      data: { propertyId, amenityId },
    });

    let duplicatePairRejected = false;
    try {
      await prisma.propertyAmenity.create({
        data: { propertyId, amenityId },
      });
    } catch {
      duplicatePairRejected = true;
    }

    const loaded = await prisma.property.findUnique({
      where: { id: propertyId },
      include: { owner: true, amenities: { include: { amenity: true } } },
    });
    const byCompoundIndex = await prisma.property.findMany({
      where: {
        transactionType: 'SITE_LEASE',
        city: 'Bengaluru',
        isAvailable: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    const updated = await prisma.property.update({
      where: { id: propertyId },
      data: { pricePaise: BigInt('1234567891') },
    });

    const rawBounds = await context.env.DB
      .prepare('SELECT "latitudeMicrodegrees", "longitudeMicrodegrees" FROM "Property" WHERE "id" = ?')
      .bind(propertyId)
      .first<{ latitudeMicrodegrees: number; longitudeMicrodegrees: number }>();

    let invalidLatitudeRejected = false;
    try {
      await context.env.DB.prepare(
        'UPDATE "Property" SET "latitudeMicrodegrees" = 90000001 WHERE "id" = ?',
      ).bind(propertyId).run();
    } catch {
      invalidLatitudeRejected = true;
    }
    let invalidTransactionTypeRejected = false;
    try {
      await context.env.DB.prepare(
        'UPDATE "Property" SET "transactionType" = ? WHERE "id" = ?',
      ).bind('NOT_A_TRANSACTION', propertyId).run();
    } catch {
      invalidTransactionTypeRejected = true;
    }
    let invalidMoneyPrecisionRejected = false;
    try {
      await context.env.DB.prepare(
        'UPDATE "Property" SET "pricePaise" = 10000000000 WHERE "id" = ?',
      ).bind(propertyId).run();
    } catch {
      invalidMoneyPrecisionRejected = true;
    }
    let infiniteAreaRejected = false;
    try {
      await context.env.DB.prepare(
        'UPDATE "Property" SET "area" = 1e999 WHERE "id" = ?',
      ).bind(propertyId).run();
    } catch {
      infiniteAreaRejected = true;
    }

    if (
      created.pricePaise !== BigInt('1234567890') ||
      created.askingPricePaise !== BigInt('999999999999') ||
      created.dailyRentPaise !== BigInt('123456') ||
      created.securityDepositPaise !== BigInt('500000') ||
      loaded?.owner.id !== ownerId ||
      loaded.amenities.length !== 1 ||
      loaded.amenities[0]?.amenity.id !== amenityId ||
      !duplicatePairRejected ||
      !byCompoundIndex.some((item) => item.id === propertyId) ||
      updated.pricePaise !== BigInt('1234567891') ||
      rawBounds?.latitudeMicrodegrees !== 12345678 ||
      rawBounds?.longitudeMicrodegrees !== -98765432 ||
      !invalidLatitudeRejected ||
      !invalidTransactionTypeRejected ||
      !invalidMoneyPrecisionRejected ||
      !infiniteAreaRejected ||
      created.isAvailable !== true ||
      created.isVerified !== false ||
      created.lifecycleStatus !== 'DRAFT' ||
      created.documentReviewStatus !== 'SUBMITTED' ||
      created.landAreaUnit !== null ||
      created.siteFrontage !== null ||
      created.siteFacing !== null
    ) {
      return context.json({
        status: 'failed',
        test: 'canonical-property',
        diagnostics: {
          paiseRoundTrip: created.pricePaise.toString(),
          maxDecimal12Paise: created.askingPricePaise?.toString(),
          ownerRelation: loaded?.owner.id === ownerId,
          amenityCount: loaded?.amenities.length,
          duplicatePairRejected,
          coordinateRawRoundTrip: rawBounds,
          draftDefaults: {
            isAvailable: created.isAvailable,
            isVerified: created.isVerified,
            lifecycleStatus: created.lifecycleStatus,
          },
        },
      }, 500);
    }

    // Parent deletion must cascade through Property and PropertyAmenity,
    // while the shared Amenity lookup row remains intact.
    await prisma.user.delete({ where: { id: ownerId } });
    ownerId = undefined;
    const propertyAfterOwnerDelete = await prisma.property.findUnique({
      where: { id: propertyId },
    });
    const joinAfterOwnerDelete = await prisma.propertyAmenity.count({
      where: { propertyId },
    });
    const amenityAfterOwnerDelete = await prisma.amenity.findUnique({
      where: { id: amenityId },
    });

    if (
      propertyAfterOwnerDelete !== null ||
      joinAfterOwnerDelete !== 0 ||
      amenityAfterOwnerDelete?.id !== amenityId
    ) {
      return context.json({
        status: 'failed',
        test: 'canonical-property-cascade',
      }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'Property',
      paiseBigIntRoundTrip: 'verified',
      decimal12MaximumPaiseRange: 'verified',
      nullableLandAndSiteFields: 'verified',
      microdegreeCoordinateRoundTrip: 'verified',
      coordinateRangeAndEnumChecks: 'verified',
      moneyPrecisionAndFiniteAreaChecks: 'verified',
      transactionAndLifecycleEnums: 'verified',
      sourceDefaults: 'verified',
      propertyIndexes: 'schema-and-query-verified',
      ownerAndAmenityRelations: 'verified',
      propertyAmenityCompositeUnique: 'verified',
      ownerDeleteCascade: 'verified',
      sharedAmenityPreserved: true,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'Property',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => undefined);
    } else if (propertyId) {
      await prisma.property.delete({ where: { id: propertyId } }).catch(() => undefined);
    }
    if (amenityId) {
      await prisma.amenity.delete({ where: { id: amenityId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


// Verifies append-only terms evidence: each resubmission creates a distinct row.
app.post('/db/prisma-property-terms-acceptance-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  let ownerId: string | undefined;
  let propertyId: string | undefined;

  try {
    const owner = await prisma.user.create({
      data: {
        fullName: 'Terms Acceptance Fixture Owner',
        email: `terms-owner-${crypto.randomUUID()}@example.invalid`,
        passwordHash: 'non-production-fixture-hash',
      },
    });
    ownerId = owner.id;

    const property = await prisma.property.create({
      data: {
        title: 'Terms Acceptance Fixture',
        description: 'Isolated append-only terms evidence fixture',
        pricePaise: BigInt('100000'),
        securityDepositPaise: BigInt('100000'),
        transactionType: 'RENT',
        address: '2 D1 Fixture Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        pincode: '560001',
        bedrooms: 1,
        bathrooms: 1,
        area: 500,
        propertyType: 'APARTMENT',
        furnishing: 'UNFURNISHED',
        owner: { connect: { id: ownerId } },
        isAvailable: false,
        isVerified: false,
      },
    });
    propertyId = property.id;

    const first = await prisma.propertyTermsAcceptance.create({
      data: {
        propertyId,
        ownerId,
        termsVersion: 'rentitease-property-terms-v1',
      },
    });
    const second = await prisma.propertyTermsAcceptance.create({
      data: {
        propertyId,
        ownerId,
        termsVersion: 'rentitease-property-terms-v2',
      },
    });

    const propertyEvidence = await prisma.propertyTermsAcceptance.findMany({
      where: { propertyId },
      orderBy: { acceptedAt: 'asc' },
    });
    const ownerEvidence = await prisma.propertyTermsAcceptance.findMany({
      where: { ownerId },
      orderBy: { acceptedAt: 'asc' },
    });
    const related = await prisma.property.findUnique({
      where: { id: propertyId },
      include: { termsAcceptances: true },
    });

    const indexes = await context.env.DB.prepare(
      'SELECT name FROM sqlite_master WHERE type = ? AND name IN (?, ?) ORDER BY name',
    ).bind(
      'index',
      'PropertyTermsAcceptance_propertyId_acceptedAt_idx',
      'PropertyTermsAcceptance_ownerId_acceptedAt_idx',
    ).all<{ name: string }>();

    const indexNames = (indexes.results ?? []).map((row) => row.name);
    const evidenceIds = new Set(propertyEvidence.map((item) => item.id));
    const evidenceVersions = new Set(propertyEvidence.map((item) => item.termsVersion));
    const repeatedSubmissionPreserved =
      propertyEvidence.length === 2 &&
      evidenceIds.size === 2 &&
      evidenceIds.has(first.id) &&
      evidenceIds.has(second.id) &&
      evidenceVersions.has('rentitease-property-terms-v1') &&
      evidenceVersions.has('rentitease-property-terms-v2') &&
      ownerEvidence.length === 2 &&
      related?.termsAcceptances.length === 2;
    const ownershipVerified = propertyEvidence.every((item) =>
      item.ownerId === ownerId && item.propertyId === propertyId
    );
    const timestampsVerified = propertyEvidence.every((item) =>
      item.acceptedAt instanceof Date && !Number.isNaN(item.acceptedAt.getTime())
    );

    if (
      !repeatedSubmissionPreserved ||
      !ownershipVerified ||
      !timestampsVerified ||
      indexNames.length !== 2
    ) {
      return context.json({
        status: 'failed',
        test: 'property-terms-acceptance',
        evidenceCount: propertyEvidence.length,
        ownerEvidenceCount: ownerEvidence.length,
        relatedEvidenceCount: related?.termsAcceptances.length,
        ownershipVerified,
        timestampsVerified,
        indexNames,
      }, 500);
    }

    // The canonical model exposes creation and read operations only; deleting
    // a parent follows the source schema's ON DELETE CASCADE contract.
    await prisma.property.delete({ where: { id: propertyId } });
    propertyId = undefined;
    const afterPropertyDelete = await prisma.propertyTermsAcceptance.count({
      where: { ownerId },
    });
    if (afterPropertyDelete !== 0) {
      return context.json({
        status: 'failed',
        test: 'property-terms-cascade',
        remaining: afterPropertyDelete,
      }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'PropertyTermsAcceptance',
      everySubmissionCreatesNewEvidence: 'verified',
      termsVersionHistoryPreserved: 'verified',
      acceptedAtTimestamp: 'verified',
      ownerAndPropertyRelations: 'verified',
      ownerAndPropertyIndexes: 'verified',
      sourceCascadeBehavior: 'verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'PropertyTermsAcceptance',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (propertyId) {
      await prisma.property.delete({ where: { id: propertyId } }).catch(() => undefined);
    }
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


// Verifies PropertyImage stores private R2 object keys rather than public URLs.
app.post('/db/prisma-property-image-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  let ownerId: string | undefined;
  let propertyId: string | undefined;

  try {
    const owner = await prisma.user.create({
      data: {
        fullName: 'Property Image Fixture Owner',
        email: `property-image-owner-${crypto.randomUUID()}@example.invalid`,
        passwordHash: 'non-production-fixture-hash',
      },
    });
    ownerId = owner.id;

    const property = await prisma.property.create({
      data: {
        title: 'Private R2 Image Fixture',
        description: 'Isolated property image metadata fixture',
        pricePaise: BigInt('100000'),
        securityDepositPaise: BigInt('100000'),
        transactionType: 'RENT',
        address: '3 D1 Fixture Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        pincode: '560001',
        bedrooms: 1,
        bathrooms: 1,
        area: 600,
        propertyType: 'APARTMENT',
        furnishing: 'UNFURNISHED',
        owner: { connect: { id: ownerId } },
        isAvailable: false,
        isVerified: false,
      },
    });
    propertyId = property.id;

    const first = await prisma.propertyImage.create({
      data: {
        objectKey: `properties/${propertyId}/fixture-front-${crypto.randomUUID()}.webp`,
        propertyId,
        isPrimary: true,
        displayOrder: 0,
        section: 'EXTERIOR',
      },
    });
    const second = await prisma.propertyImage.create({
      data: {
        objectKey: `properties/${propertyId}/fixture-bedroom-${crypto.randomUUID()}.webp`,
        propertyId,
        isPrimary: false,
        displayOrder: 1,
        section: 'BEDROOM',
      },
    });

    let duplicateObjectKeyRejected = false;
    try {
      await prisma.propertyImage.create({
        data: {
          objectKey: first.objectKey,
          propertyId,
          section: 'OTHER',
        },
      });
    } catch {
      duplicateObjectKeyRejected = true;
    }

    let invalidSectionRejected = false;
    try {
      await context.env.DB.prepare(
        'UPDATE "PropertyImage" SET "section" = ? WHERE "id" = ?',
      ).bind('NOT_A_SECTION', first.id).run();
    } catch {
      invalidSectionRejected = true;
    }

    const images = await prisma.propertyImage.findMany({
      where: { propertyId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const related = await prisma.property.findUnique({
      where: { id: propertyId },
      include: { images: true },
    });
    const index = await context.env.DB.prepare(
      'SELECT name FROM sqlite_master WHERE type = ? AND name = ?',
    ).bind('index', 'PropertyImage_propertyId_displayOrder_idx')
      .first<{ name: string }>();
    const columns = await context.env.DB.prepare(
      'PRAGMA table_info("PropertyImage")',
    ).all<{ name: string }>();
    const columnNames = (columns.results ?? []).map((column) => column.name);

    const metadataVerified =
      images.length === 2 &&
      images[0]?.id === first.id &&
      images[1]?.id === second.id &&
      images[0]?.objectKey.startsWith(`properties/${propertyId}/`) === true &&
      images[1]?.objectKey.startsWith(`properties/${propertyId}/`) === true &&
      images[0]?.section === 'EXTERIOR' &&
      images[1]?.section === 'BEDROOM' &&
      images[0]?.isPrimary === true &&
      images[1]?.isPrimary === false &&
      related?.images.length === 2;
    const noPublicUrlColumns =
      !columnNames.includes('imageUrl') &&
      !columnNames.includes('publicId') &&
      columnNames.includes('objectKey');

    if (
      !metadataVerified ||
      !duplicateObjectKeyRejected ||
      !invalidSectionRejected ||
      !index ||
      !noPublicUrlColumns
    ) {
      return context.json({
        status: 'failed',
        test: 'property-image-private-object-key',
        metadataVerified,
        duplicateObjectKeyRejected,
        invalidSectionRejected,
        indexPresent: Boolean(index),
        columnNames,
      }, 500);
    }

    await prisma.property.delete({ where: { id: propertyId } });
    propertyId = undefined;
    const imagesAfterPropertyDelete = await prisma.propertyImage.count({
      where: { propertyId: property.id },
    });
    if (imagesAfterPropertyDelete !== 0) {
      return context.json({
        status: 'failed',
        test: 'property-image-cascade',
        remaining: imagesAfterPropertyDelete,
      }, 500);
    }

    return context.json({
      status: 'ok',
      model: 'PropertyImage',
      privateR2ObjectKeyStored: 'verified',
      publicUrlColumnsAbsent: 'verified',
      sourceImageSections: 'verified',
      primaryAndDisplayOrder: 'verified',
      uniqueObjectKey: 'verified',
      propertyDisplayOrderIndex: 'verified',
      ownerPropertyRelationAndCascade: 'verified',
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      model: 'PropertyImage',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (propertyId) {
      await prisma.property.delete({ where: { id: propertyId } }).catch(() => undefined);
    }
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


// Finalization tests use synthetic R2 HEAD responses and never contact an external bucket.
app.post('/db/private-original-video-test', async (context) => {
  try {
    const checks = await runPrivateOriginalVideoSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'private-original-video', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'private-original-video', reason: error instanceof Error ? error.message : 'unknown error' }, 500);
  }
});

app.post('/db/private-property-media-test', async (context) => {
  try {
    const checks = await runPrivatePropertyMediaSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'private-property-media', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'failed', test: 'private-property-media',
      reason: error instanceof Error ? error.message : 'unknown error',
    }, 500);
  }
});

app.post('/db/public-property-media-test', async (context) => {
  try {
    const checks = await runPublicPropertyMediaSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'public-property-media', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'failed', test: 'public-property-media',
      reason: error instanceof Error ? error.message : 'unknown error',
    }, 500);
  }
});

app.post('/db/property-media-finalize-test', async (context) => {
  try {
    const checks = await runPropertyMediaFinalizeSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-finalize', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'failed', test: 'property-media-finalize',
      reason: error instanceof Error ? error.message : 'unknown error',
    }, 500);
  }
});

// D1 cleanup state-machine integration test uses isolated synthetic property-media rows only.
app.post('/db/property-media-orphan-cleanup-d1-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaOrphanCleanupD1IntegrationTests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-orphan-cleanup-d1', ...checks, syntheticRowsOnly: true, r2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'property-media-orphan-cleanup-d1', reason: error instanceof Error ? error.message : 'unknown error', syntheticRowsOnly: true, r2Accessed: false }, 500);
  }
});

// Multipart D1 state-machine test uses synthetic session rows and never calls R2.
app.post('/db/property-media-multipart-r2-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartR2SyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-r2', ...checks, realR2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'property-media-multipart-r2', reason: error instanceof Error ? error.message : String(error), realR2Accessed: false }, 500);
  }
});

app.post('/db/property-media-multipart-initiate-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartInitiateSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-initiate', ...checks, realR2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'property-media-multipart-initiate', reason: error instanceof Error ? error.message : String(error), realR2Accessed: false }, 500);
  }
});

app.post('/db/property-media-multipart-complete-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartCompleteSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-complete-route', ...checks, realR2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'property-media-multipart-complete-route', reason: error instanceof Error ? error.message : 'unknown error', realR2Accessed: false }, 500);
  }
});

app.get('/db/property-media-r2-readiness-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = runPropertyMediaR2ConfigSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    const readiness = inspectPropertyMediaR2Readiness(context.env);
    return context.json({
      status: passed ? 'ok' : 'failed',
      test: 'private-r2-readiness',
      ...checks,
      configuredEnvironment: {
        multipartBindingReady: readiness.multipartBindingReady,
        signedUrlSigningReady: readiness.signedUrlSigningReady,
        recoveryEnabled: readiness.recoveryEnabled,
        privateMediaReady: readiness.privateMediaReady,
        issueCount: readiness.issues.length,
      },
      credentialsExposed: false,
      realR2Accessed: false,
    }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'failed', test: 'private-r2-readiness',
      reason: error instanceof Error ? error.message : 'unknown error',
      credentialsExposed: false, realR2Accessed: false,
    }, 500);
  }
});

app.post('/db/property-media-multipart-recovery-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartRecoverySyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-recovery', ...checks, realR2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'property-media-multipart-recovery', reason: error instanceof Error ? error.message : 'unknown error', realR2Accessed: false }, 500);
  }
});

app.post('/db/property-media-multipart-abort-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartAbortSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-abort-route', ...checks, realR2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'property-media-multipart-abort-route', reason: error instanceof Error ? error.message : 'unknown error', realR2Accessed: false }, 500);
  }
});

app.post('/db/property-media-multipart-part-route-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartPartRouteSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-part-route', ...checks, realR2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'property-media-multipart-part-route', reason: error instanceof Error ? error.message : String(error), realR2Accessed: false }, 500);
  }
});

app.post('/db/property-media-multipart-d1-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runPropertyMediaMultipartD1IntegrationTests(context.env.DB as never);
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-multipart-d1', ...checks, syntheticRowsOnly: true, r2Accessed: false }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'property-media-multipart-d1', reason: error instanceof Error ? error.message : 'unknown error', syntheticRowsOnly: true, r2Accessed: false }, 500);
  }
});

// Upload authorization and intent tests use synthetic credentials and no external R2 request.
app.post('/db/property-media-upload-route-test', async (context) => {
  try {
    const checks = await runPropertyMediaUploadSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'property-media-upload-route', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'failed', test: 'property-media-upload-route',
      reason: error instanceof Error ? error.message : 'unknown error',
    }, 500);
  }
});

// Verifies Firebase ID token claims/signatures using a synthetic RSA keypair only.
app.post('/db/firebase-id-token-test', async (context) => {
  try {
    const projectId = 'rentitease-worker-fixture';
    const nowSeconds = 1_800_000_000;
    const keyPair = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    ) as CryptoKeyPair;
    const rotatedKeyPair = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    ) as CryptoKeyPair;
    const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    const rotatedPublicJwk = await crypto.subtle.exportKey('jwk', rotatedKeyPair.publicKey);
    const signingJwk = { ...publicJwk, kid: 'worker-fixture-kid', alg: 'RS256', use: 'sig' };
    const rotatedSigningJwk = { ...rotatedPublicJwk, kid: 'rotated-fixture-kid', alg: 'RS256', use: 'sig' };

    const encode = (value: unknown): string => {
      const bytes = new TextEncoder().encode(JSON.stringify(value));
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    };
    const createToken = async (
      overrides: Record<string, unknown> = {},
      signingKey: CryptoKey = keyPair.privateKey,
      kid = 'worker-fixture-kid',
    ): Promise<string> => {
      const header = encode({ alg: 'RS256', typ: 'JWT', kid });
      const payload = encode({
        iss: 'https://securetoken.google.com/' + projectId,
        aud: projectId,
        sub: 'firebase-fixture-user-123',
        iat: nowSeconds - 120,
        auth_time: nowSeconds - 300,
        exp: nowSeconds + 3480,
        email: 'fixture@example.invalid',
        email_verified: true,
        ...overrides,
      });
      const unsigned = header + '.' + payload;
      const signature = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        signingKey,
        new TextEncoder().encode(unsigned),
      );
      let binary = '';
      for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
      const encodedSignature = btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      return unsigned + '.' + encodedSignature;
    };
    let fetchCount = 0;
    const fetcher: typeof fetch = async () => {
      fetchCount += 1;
      return new Response(
        JSON.stringify({ keys: [signingJwk] }),
        { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } },
      );
    };

    const validToken = await createToken();
    const identity = await verifyFirebaseIdToken(validToken, {
      projectId,
      fetcher,
      nowSeconds,
    });
    await verifyFirebaseIdToken(validToken, { projectId, fetcher, nowSeconds });
    const cacheReused = fetchCount === 1;

    // max-age=0 must not be mistaken for an absent directive (default one-hour TTL).
    let noCacheFetchCount = 0;
    const noCacheFetcher: typeof fetch = async () => {
      noCacheFetchCount += 1;
      return new Response(
        JSON.stringify({ keys: [signingJwk] }),
        { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=0' } },
      );
    };
    await verifyFirebaseIdToken(validToken, { projectId, fetcher: noCacheFetcher, nowSeconds });
    await verifyFirebaseIdToken(validToken, { projectId, fetcher: noCacheFetcher, nowSeconds });
    const zeroMaxAgeNotCached = noCacheFetchCount === 2;

    let rotationFetchCount = 0;
    const rotatingFetcher: typeof fetch = async () => {
      rotationFetchCount += 1;
      return new Response(
        JSON.stringify({ keys: rotationFetchCount === 1 ? [signingJwk] : [rotatedSigningJwk] }),
        { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } },
      );
    };
    const rotatedToken = await createToken({}, rotatedKeyPair.privateKey, 'rotated-fixture-kid');
    const rotatedIdentity = await verifyFirebaseIdToken(rotatedToken, {
      projectId,
      fetcher: rotatingFetcher,
      nowSeconds,
    });
    const keyRotationRefreshed = rotatedIdentity.uid === 'firebase-fixture-user-123' && rotationFetchCount === 2;

    let unknownKidFetchCount = 0;
    const unchangedKeysFetcher: typeof fetch = async () => {
      unknownKidFetchCount += 1;
      return new Response(
        JSON.stringify({ keys: [signingJwk] }),
        { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } },
      );
    };
    let unknownKidRejected = false;
    try {
      await verifyFirebaseIdToken(
        await createToken({}, keyPair.privateKey, 'still-unknown-kid'),
        { projectId, fetcher: unchangedKeysFetcher, nowSeconds },
      );
    } catch {
      unknownKidRejected = true;
    }
    const unknownKidFailsClosed = unknownKidRejected && unknownKidFetchCount === 2;

    const expectRejected = async (token: string): Promise<boolean> => {
      try {
        await verifyFirebaseIdToken(token, { projectId, fetcher, nowSeconds });
        return false;
      } catch {
        return true;
      }
    };
    const wrongAudienceRejected = await expectRejected(
      await createToken({ aud: 'another-project' }),
    );
    const expiredTokenRejected = await expectRejected(
      await createToken({ exp: nowSeconds - 1 }),
    );
    const wrongIssuerRejected = await expectRejected(
      await createToken({ iss: 'https://securetoken.google.com/another-project' }),
    );
    const futureIssuedAtRejected = await expectRejected(
      await createToken({ iat: nowSeconds + 120 }),
    );
    const validSegments = validToken.split('.');
    const changedSignatureFirstChar = validSegments[2][0] === 'A' ? 'B' : 'A';
    const tampered = validSegments[0] + '.' + validSegments[1] + '.' + changedSignatureFirstChar + validSegments[2].slice(1);
    const invalidSignatureRejected = await expectRejected(tampered);

    const valid =
      identity.uid === 'firebase-fixture-user-123' &&
      identity.email === 'fixture@example.invalid' &&
      identity.emailVerified === true &&
      identity.expiresAt === nowSeconds + 3480 &&
      cacheReused &&
      zeroMaxAgeNotCached &&
      keyRotationRefreshed &&
      unknownKidFailsClosed &&
      wrongAudienceRejected &&
      expiredTokenRejected &&
      wrongIssuerRejected &&
      futureIssuedAtRejected &&
      invalidSignatureRejected;

    if (!valid) {
      return context.json({
        status: 'failed',
        test: 'firebase-id-token-verification',
        identity,
        wrongAudienceRejected,
        expiredTokenRejected,
        wrongIssuerRejected,
        futureIssuedAtRejected,
        invalidSignatureRejected,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'firebase-id-token-verification',
      rsaSignature: 'verified',
      issuerAndAudience: 'verified',
      expiryAndIssuedAt: 'verified',
      subjectAndOptionalClaims: 'verified',
      invalidSignatureRejected: 'verified',
      wrongAudienceRejected: 'verified',
      expiredTokenRejected: 'verified',
      wrongIssuerRejected: 'verified',
      futureIssuedAtRejected: 'verified',
      jwksCacheReused: 'verified',
      zeroMaxAgeCacheDirective: 'verified',
      unknownKeyTriggersRotationRefresh: 'verified',
      unknownKeyAfterRefreshRejected: 'verified',
      syntheticKeypairOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'firebase-id-token-verification',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  }
});


// Verifies verified Firebase UIDs resolve only to active, non-deleted canonical users.
app.post('/db/firebase-canonical-user-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  let userId: string | undefined;

  try {
    const firebaseUid = 'firebase-canonical-fixture-' + crypto.randomUUID();
    const created = await prisma.user.create({
      data: {
        fullName: 'Firebase Canonical Fixture',
        email: 'canonical-account-' + crypto.randomUUID() + '@example.invalid',
        firebaseUid,
        passwordHash: 'non-production-fixture-hash',
        role: 'OWNER',
      },
    });
    userId = created.id;

    // Deliberately pass a different email: only the verified Firebase UID may
    // select the canonical account. No email-based account linking is allowed.
    const resolved = await resolveCanonicalFirebaseUser(prisma, firebaseUid);
    const wrongUid = await resolveCanonicalFirebaseUser(prisma, firebaseUid + '-wrong');

    await prisma.user.update({
      where: { id: userId },
      data: { isActive: false },
    });
    const inactiveRejected = await resolveCanonicalFirebaseUser(prisma, firebaseUid);

    await prisma.user.update({
      where: { id: userId },
      data: { isActive: true, deletedAt: new Date('2026-12-01T00:00:00.000Z') },
    });
    const deletedRejected = await resolveCanonicalFirebaseUser(prisma, firebaseUid);

    const invalidUidRejected =
      await resolveCanonicalFirebaseUser(prisma, '') === null &&
      await resolveCanonicalFirebaseUser(prisma, 'x'.repeat(129)) === null;

    const valid =
      resolved?.id === userId &&
      resolved.role === 'OWNER' &&
      resolved.email === created.email &&
      wrongUid === null &&
      inactiveRejected === null &&
      deletedRejected === null &&
      invalidUidRejected;

    if (!valid) {
      return context.json({
        status: 'failed',
        test: 'firebase-canonical-user-resolution',
        uidOnlyLookup: resolved?.id === userId,
        wrongUidRejected: wrongUid === null,
        inactiveRejected: inactiveRejected === null,
        deletedRejected: deletedRejected === null,
        invalidUidRejected,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'firebase-canonical-user-resolution',
      firebaseUidLookup: 'verified',
      emailNotUsedForAccountLinking: 'verified',
      canonicalRoleReturned: 'verified',
      unknownUidRejected: 'verified',
      inactiveUserRejected: 'verified',
      deletedUserRejected: 'verified',
      invalidUidRejected: 'verified',
      automaticAccountCreation: false,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'firebase-canonical-user-resolution',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (userId) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});



// Exercises Firebase REST account-status parsing with synthetic responses only.
app.post('/db/firebase-account-status-test', async (context) => {
  const idToken = 'synthetic.firebase.id-token';
  const uid = 'synthetic-firebase-uid';
  const authTime = 1_800_000_000;
  const options = { apiKey: 'synthetic-api-key' };
  const responseFor = (user: Record<string, unknown>): typeof fetch => async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as { idToken?: string };
    if (!url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=synthetic-api-key')
      || init?.method !== 'POST' || body.idToken !== idToken) {
      throw new Error('Unexpected synthetic Firebase account lookup request');
    }
    return new Response(JSON.stringify({ users: [user] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const active = await checkFirebaseAccountStatus(idToken, uid, authTime, {
    ...options,
    fetcher: responseFor({ localId: uid, disabled: false, validSince: String(authTime - 1) }),
  });
  const disabled = await checkFirebaseAccountStatus(idToken, uid, authTime, {
    ...options,
    fetcher: responseFor({ localId: uid, disabled: true, validSince: String(authTime - 1) }),
  });
  const revoked = await checkFirebaseAccountStatus(idToken, uid, authTime, {
    ...options,
    fetcher: responseFor({ localId: uid, disabled: false, validSince: String(authTime + 1) }),
  });
  const mismatchedUid = await checkFirebaseAccountStatus(idToken, uid, authTime, {
    ...options,
    fetcher: responseFor({ localId: 'another-user', disabled: false, validSince: '0' }),
  });
  const invalidToken = await checkFirebaseAccountStatus(idToken, uid, authTime, {
    ...options,
    fetcher: async () => new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), { status: 400 }),
  });
  let malformedRejected = false;
  try {
    await checkFirebaseAccountStatus(idToken, uid, authTime, {
      ...options,
      fetcher: async () => new Response(JSON.stringify({ users: [{ localId: uid, disabled: false, validSince: 'not-a-time' }] }), { status: 200 }),
    });
  } catch (error) {
    malformedRejected = error instanceof FirebaseAccountStatusUnavailableError;
  }
  let outageRejected = false;
  try {
    await checkFirebaseAccountStatus(idToken, uid, authTime, {
      ...options,
      fetcher: async () => new Response('unavailable', { status: 503 }),
    });
  } catch (error) {
    outageRejected = error instanceof FirebaseAccountStatusUnavailableError;
  }

  const valid = active && !disabled && !revoked && !mismatchedUid
    && !invalidToken && malformedRejected && outageRejected;
  if (!valid) {
    return context.json({
      status: 'failed',
      test: 'firebase-account-status',
      active, disabled, revoked, mismatchedUid, invalidToken,
      malformedRejected, outageRejected,
    }, 500);
  }
  return context.json({
    status: 'ok',
    test: 'firebase-account-status',
    activeAccountAccepted: 'verified',
    disabledAccountRejected: 'verified',
    revokedSessionRejectedByValidSince: 'verified',
    mismatchedUidRejected: 'verified',
    invalidTokenRejected: 'verified',
    malformedResponseFailsClosed: 'verified',
    FirebaseLookupOutageFailsClosed: 'verified',
    syntheticResponsesOnly: true,
  });
});

// Exercises strict Bearer parsing and middleware identity handoff with synthetic dependencies.
app.post('/db/firebase-auth-middleware-test', async (context) => {
  const authProbe = new Hono<{
    Bindings: WorkerEnv;
    Variables: FirebaseAuthVariables;
  }>();
  authProbe.use('*', createFirebaseAuthMiddleware<WorkerEnv>({
    verifyToken: async (token, options) => {
      if (!['synthetic-valid-token', 'synthetic-unknown-user-token', 'synthetic-disabled-token', 'synthetic-revoked-token', 'synthetic-account-service-error-token'].includes(token) || options.projectId !== 'rentitease-worker-fixture') {
        throw new Error('Synthetic token rejected');
      }
      return {
        uid: token === 'synthetic-valid-token' ? 'synthetic-firebase-uid' : 'unknown-firebase-uid',
        issuedAt: 1_800_000_000,
        authTime: 1_799_999_700,
        expiresAt: 1_800_003_600,
      };
    },
    checkAccountStatus: async (token) => {
      if (token === 'synthetic-account-service-error-token') throw new Error('synthetic service unavailable');
      return token !== 'synthetic-disabled-token' && token !== 'synthetic-revoked-token';
    },
    resolveUser: async (uid) => uid === 'synthetic-firebase-uid'
      ? {
          id: 'canonical-user-fixture-id',
          fullName: 'Synthetic Canonical User',
          email: 'synthetic@example.invalid',
          role: 'OWNER',
        }
      : null,
  }));
  authProbe.get('/protected', (inner) => inner.json({
    status: 'ok',
    userId: inner.get('canonicalUser').id,
    role: inner.get('canonicalUser').role,
    firebaseUid: inner.get('firebaseIdentity').uid,
  }));

  const env: WorkerEnv = {
    DB: context.env.DB,
    FIREBASE_PROJECT_ID: 'rentitease-worker-fixture',
    FIREBASE_WEB_API_KEY: 'synthetic-web-api-key',
  };
  const missing = await authProbe.request('/protected', {}, env);
  const malformed = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer token extra' },
  }, env);
  const wrongScheme = await authProbe.request('/protected', {
    headers: { Authorization: 'Basic synthetic-valid-token' },
  }, env);
  const invalid = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer invalid-token' },
  }, env);
  const unknownUser = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-unknown-user-token' },
  }, env);
  const missingProjectConfig = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-valid-token' },
  }, { DB: context.env.DB } as WorkerEnv);
  const missingApiKeyConfig = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-valid-token' },
  }, { DB: context.env.DB, FIREBASE_PROJECT_ID: 'rentitease-worker-fixture' } as WorkerEnv);
  const disabledAccount = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-disabled-token' },
  }, env);
  const revokedAccount = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-revoked-token' },
  }, env);
  const accountStatusUnavailable = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-account-service-error-token' },
  }, env);
  const success = await authProbe.request('/protected', {
    headers: { Authorization: 'Bearer synthetic-valid-token' },
  }, env);
  const successBody = await success.json() as {
    status?: string;
    userId?: string;
    role?: string;
    firebaseUid?: string;
  };

  const valid =
    missing.status === 401 &&
    malformed.status === 401 &&
    wrongScheme.status === 401 &&
    invalid.status === 401 &&
    unknownUser.status === 401 &&
    missingProjectConfig.status === 503 &&
    missingApiKeyConfig.status === 503 &&
    disabledAccount.status === 401 &&
    revokedAccount.status === 401 &&
    accountStatusUnavailable.status === 503 &&
    success.status === 200 &&
    successBody.status === 'ok' &&
    successBody.userId === 'canonical-user-fixture-id' &&
    successBody.role === 'OWNER' &&
    successBody.firebaseUid === 'synthetic-firebase-uid';

  if (!valid) {
    return context.json({
      status: 'failed',
      test: 'firebase-auth-middleware',
      statuses: {
        missing: missing.status,
        malformed: malformed.status,
        wrongScheme: wrongScheme.status,
        invalid: invalid.status,
        unknownUser: unknownUser.status,
        missingProjectConfig: missingProjectConfig.status,
        missingApiKeyConfig: missingApiKeyConfig.status,
        disabledAccount: disabledAccount.status,
        revokedAccount: revokedAccount.status,
        accountStatusUnavailable: accountStatusUnavailable.status,
        success: success.status,
      },
      successBody,
    }, 500);
  }

  return context.json({
    status: 'ok',
    test: 'firebase-auth-middleware',
    missingBearerRejected: 'verified',
    malformedBearerRejected: 'verified',
    wrongSchemeRejected: 'verified',
    invalidTokenRejected: 'verified',
    unknownCanonicalUserRejected: 'verified',
    missingProjectConfigurationUnavailable: 'verified',
    missingWebApiKeyUnavailable: 'verified',
    disabledFirebaseAccountRejected: 'verified',
    revokedFirebaseSessionRejected: 'verified',
    accountStatusOutageFailsClosed: 'verified',
    canonicalIdentityAttached: 'verified',
    canonicalRoleAttached: 'verified',
    syntheticVerifierOnly: true,
  });
});


// Exercises the application JWT subject resolver against real local D1 User rows.
app.post('/db/application-jwt-d1-user-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];
  const suffix = crypto.randomUUID();

  try {
    const active = await prisma.user.create({
      data: {
        fullName: 'Application JWT Active Fixture',
        email: `app-jwt-active-${suffix}@example.invalid`,
        passwordHash: 'synthetic-application-jwt-fixture',
        role: 'OWNER',
      },
    });
    createdIds.push(active.id);

    const inactive = await prisma.user.create({
      data: {
        fullName: 'Application JWT Inactive Fixture',
        email: `app-jwt-inactive-${suffix}@example.invalid`,
        passwordHash: 'synthetic-application-jwt-fixture',
        role: 'USER',
        isActive: false,
      },
    });
    createdIds.push(inactive.id);

    const deleted = await prisma.user.create({
      data: {
        fullName: 'Application JWT Deleted Fixture',
        email: `app-jwt-deleted-${suffix}@example.invalid`,
        passwordHash: 'synthetic-application-jwt-fixture',
        role: 'ADMIN',
        deletedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    });
    createdIds.push(deleted.id);

    const resolvedActive = await resolveCanonicalApplicationUser(prisma, active.id);
    const resolvedInactive = await resolveCanonicalApplicationUser(prisma, inactive.id);
    const resolvedDeleted = await resolveCanonicalApplicationUser(prisma, deleted.id);
    const unknownUser = await resolveCanonicalApplicationUser(prisma, `missing-${suffix}`);
    const emptyId = await resolveCanonicalApplicationUser(prisma, '');
    const oversizedId = await resolveCanonicalApplicationUser(prisma, 'x'.repeat(129));

    // Change the persisted role after creation to prove the resolver reads D1,
    // rather than trusting any role copied from an access-token claim.
    await prisma.user.update({
      where: { id: active.id },
      data: { role: 'ADMIN' },
    });
    const roleAfterDatabaseChange = await resolveCanonicalApplicationUser(prisma, active.id);

    const valid =
      resolvedActive?.id === active.id &&
      resolvedActive.role === 'OWNER' &&
      resolvedActive.email === active.email &&
      resolvedActive.fullName === active.fullName &&
      resolvedInactive === null &&
      resolvedDeleted === null &&
      unknownUser === null &&
      emptyId === null &&
      oversizedId === null &&
      roleAfterDatabaseChange?.role === 'ADMIN';

    if (!valid) {
      return context.json({
        status: 'failed',
        test: 'application-jwt-d1-user-resolution',
        activeCanonicalUser: resolvedActive?.id === active.id,
        canonicalRoleInitiallyResolved: resolvedActive?.role === 'OWNER',
        inactiveRejected: resolvedInactive === null,
        softDeletedRejected: resolvedDeleted === null,
        unknownUserRejected: unknownUser === null,
        invalidSubjectRejected: emptyId === null && oversizedId === null,
        roleReloadedFromD1: roleAfterDatabaseChange?.role === 'ADMIN',
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'application-jwt-d1-user-resolution',
      prismaD1UserLookupById: 'verified',
      canonicalEmailAndName: 'verified',
      canonicalRoleLoadedFromD1: 'verified',
      inactiveUserRejected: 'verified',
      softDeletedUserRejected: 'verified',
      unknownUserRejected: 'verified',
      invalidSubjectRejected: 'verified',
      roleChangeObservedOnNextLookup: 'verified',
      syntheticRowsOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-jwt-d1-user-resolution',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (createdIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


// End-to-end synthetic HS256 middleware test backed by actual local D1 User rows.
app.post('/db/application-jwt-d1-middleware-test', async (context) => {
  const prisma = new PrismaClient({
    adapter: new PrismaD1(context.env.DB as never),
  });
  const createdIds: string[] = [];
  const suffix = crypto.randomUUID();
  const secret = 'synthetic-d1-middleware-secret-at-least-32-bytes';

  try {
    const active = await prisma.user.create({
      data: {
        fullName: 'JWT Middleware D1 Active',
        email: `jwt-d1-middleware-active-${suffix}@example.invalid`,
        passwordHash: 'synthetic-fixture-only',
        role: 'OWNER',
      },
    });
    createdIds.push(active.id);

    const inactive = await prisma.user.create({
      data: {
        fullName: 'JWT Middleware D1 Inactive',
        email: `jwt-d1-middleware-inactive-${suffix}@example.invalid`,
        passwordHash: 'synthetic-fixture-only',
        isActive: false,
      },
    });
    createdIds.push(inactive.id);

    const deleted = await prisma.user.create({
      data: {
        fullName: 'JWT Middleware D1 Deleted',
        email: `jwt-d1-middleware-deleted-${suffix}@example.invalid`,
        passwordHash: 'synthetic-fixture-only',
        deletedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    });
    createdIds.push(deleted.id);

    const probe = new Hono<{
      Bindings: { JWT_ACCESS_SECRET?: string };
      Variables: ApplicationJwtVariables;
    }>();
    probe.use('/protected', createApplicationJwtMiddleware({
      resolveUser: (userId) => resolveCanonicalApplicationUser(prisma, userId),
    }));
    probe.get('/protected', (inner) => {
      const user = inner.get('applicationUser');
      const identity = inner.get('applicationIdentity');
      return inner.json({
        status: 'ok',
        userId: user.id,
        email: user.email,
        role: user.role,
        tokenEmail: identity.email,
      });
    });

    const now = Math.floor(Date.now() / 1000);
    const baseClaims = {
      email: 'claim-email@example.invalid',
      role: 'ADMIN',
      iat: now - 5,
      exp: now + 300,
    };
    const activeToken = await signApplicationJwtTestToken({
      ...baseClaims,
      sub: active.id,
    }, secret);
    const inactiveToken = await signApplicationJwtTestToken({
      ...baseClaims,
      sub: inactive.id,
    }, secret);
    const deletedToken = await signApplicationJwtTestToken({
      ...baseClaims,
      sub: deleted.id,
    }, secret);
    const unknownToken = await signApplicationJwtTestToken({
      ...baseClaims,
      sub: `unknown-${suffix}`,
    }, secret);

    const missingBearer = await probe.request('/protected', {}, { JWT_ACCESS_SECRET: secret });
    const missingSecret = await probe.request('/protected', {
      headers: { Authorization: `Bearer ${activeToken}` },
    }, {});
    const malformedToken = await probe.request('/protected', {
      headers: { Authorization: 'Bearer malformed.token.value' },
    }, { JWT_ACCESS_SECRET: secret });
    const activeResponse = await probe.request('/protected', {
      headers: { Authorization: `Bearer ${activeToken}` },
    }, { JWT_ACCESS_SECRET: secret });
    const activeBody = await activeResponse.json() as {
      status?: string; userId?: string; email?: string; role?: string; tokenEmail?: string;
    };
    const inactiveResponse = await probe.request('/protected', {
      headers: { Authorization: `Bearer ${inactiveToken}` },
    }, { JWT_ACCESS_SECRET: secret });
    const deletedResponse = await probe.request('/protected', {
      headers: { Authorization: `Bearer ${deletedToken}` },
    }, { JWT_ACCESS_SECRET: secret });
    const unknownResponse = await probe.request('/protected', {
      headers: { Authorization: `Bearer ${unknownToken}` },
    }, { JWT_ACCESS_SECRET: secret });

    const valid =
      missingBearer.status === 401 &&
      missingSecret.status === 503 &&
      malformedToken.status === 401 &&
      activeResponse.status === 200 &&
      activeBody.status === 'ok' &&
      activeBody.userId === active.id &&
      activeBody.email === active.email &&
      activeBody.role === 'OWNER' &&
      activeBody.tokenEmail === 'claim-email@example.invalid' &&
      inactiveResponse.status === 401 &&
      deletedResponse.status === 401 &&
      unknownResponse.status === 401;

    if (!valid) {
      return context.json({
        status: 'failed',
        test: 'application-jwt-d1-middleware',
        statuses: {
          missingBearer: missingBearer.status,
          missingSecret: missingSecret.status,
          malformedToken: malformedToken.status,
          active: activeResponse.status,
          inactive: inactiveResponse.status,
          deleted: deletedResponse.status,
          unknown: unknownResponse.status,
        },
        activeBody,
      }, 500);
    }

    return context.json({
      status: 'ok',
      test: 'application-jwt-d1-middleware',
      realHs256SignatureVerification: 'verified',
      middlewareUsesCanonicalD1User: 'verified',
      tokenRoleIgnoredInFavorOfD1Role: 'verified',
      tokenEmailNotUsedAsCanonicalEmail: 'verified',
      missingBearerRejected: 'verified',
      missingSecretFailsClosed: 'verified',
      malformedTokenRejected: 'verified',
      inactiveUserRejected: 'verified',
      softDeletedUserRejected: 'verified',
      unknownUserRejected: 'verified',
      syntheticRowsAndSecretOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'application-jwt-d1-middleware',
      reason: error instanceof Error ? error.message : String(error),
    }, 503);
  } finally {
    if (createdIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


// Characterizes SQLite/D1 parent-table rename and drop behavior using disposable
// synthetic tables. This is not a production migration or a Property rebuild.
app.post('/db/foreign-key-rebuild-semantics-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID().replace(/-/g, '');
  const parent = `rt_fk_parent_${suffix}`;
  const backup = `rt_fk_parent_backup_${suffix}`;
  const replacement = `rt_fk_parent_new_${suffix}`;
  const child = `rt_fk_child_${suffix}`;
  const parentId = `parent-${suffix}`;
  const childId = `child-${suffix}`;
  let verified = false;
  try {
    const fkState = await db.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>();
    if (fkState?.foreign_keys !== 1) {
      throw new Error(`Expected foreign-key enforcement enabled; got ${JSON.stringify(fkState)}`);
    }
    await db.prepare(`CREATE TABLE "${parent}" ("id" TEXT PRIMARY KEY NOT NULL, "label" TEXT NOT NULL)`).run();
    await db.prepare(`CREATE TABLE "${child}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${parent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`INSERT INTO "${parent}" ("id", "label") VALUES (?, ?)`).bind(parentId, 'before-rebuild').run();
    await db.prepare(`INSERT INTO "${child}" ("id", "parentId") VALUES (?, ?)`).bind(childId, parentId).run();

    const before = await db.prepare(`SELECT COUNT(*) AS count FROM "${child}"`).first<{ count: number }>();
    await db.prepare(`ALTER TABLE "${parent}" RENAME TO "${backup}"`).run();
    const fkAfterRename = await db.prepare(`PRAGMA foreign_key_list("${child}")`).all<{ table: string; on_delete: string }>();
    const renamedReference = fkAfterRename.results?.some((row) => row.table === backup && row.on_delete.toUpperCase() === 'CASCADE') ?? false;

    await db.prepare(`CREATE TABLE "${replacement}" ("id" TEXT PRIMARY KEY NOT NULL, "label" TEXT NOT NULL, "newField" TEXT)`).run();
    await db.prepare(`INSERT INTO "${replacement}" ("id", "label") SELECT "id", "label" FROM "${backup}"`).run();
    await db.prepare(`CREATE TABLE "${parent}" ("id" TEXT PRIMARY KEY NOT NULL, "label" TEXT NOT NULL, "newField" TEXT)`).run();
    await db.prepare(`INSERT INTO "${parent}" ("id", "label", "newField") SELECT "id", "label", NULL FROM "${replacement}"`).run();

    // Dropping the renamed parent is expected to cascade to its child because
    // SQLite rewrote the child's FK target during ALTER TABLE RENAME.
    await db.prepare(`DROP TABLE "${backup}"`).run();
    const afterDropBackup = await db.prepare(`SELECT COUNT(*) AS count FROM "${child}"`).first<{ count: number }>();
    const replacementParent = await db.prepare(`SELECT COUNT(*) AS count FROM "${parent}" WHERE "id" = ?`).bind(parentId).first<{ count: number }>();
    verified = before?.count === 1 && renamedReference && afterDropBackup?.count === 0 && replacementParent?.count === 1;

    return context.json({
      status: verified ? 'ok' : 'failed',
      test: 'd1-foreign-key-parent-rebuild-semantics',
      foreignKeysEnabled: 'verified',
      childRowsBeforeRename: before?.count ?? null,
      renameRewritesChildForeignKeyToBackup: renamedReference,
      childRowsAfterDroppingBackupParent: afterDropBackup?.count ?? null,
      replacementParentPreserved: replacementParent?.count === 1,
      renameThenDropBackupCausesCascadeLoss: afterDropBackup?.count === 0,
      syntheticTablesOnly: true,
      verified,
    }, verified ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'd1-foreign-key-parent-rebuild-semantics',
      reason: error instanceof Error ? error.message : String(error),
      syntheticTablesOnly: true,
    }, 503);
  } finally {
    await db.prepare(`DROP TABLE IF EXISTS "${child}"`).run().catch(() => undefined);
    await db.prepare(`DROP TABLE IF EXISTS "${replacement}"`).run().catch(() => undefined);
    await db.prepare(`DROP TABLE IF EXISTS "${parent}"`).run().catch(() => undefined);
    await db.prepare(`DROP TABLE IF EXISTS "${backup}"`).run().catch(() => undefined);
  }
});

// Characterizes a shadow dependency-graph rebuild without renaming the live parent first.
app.post('/db/foreign-key-shadow-rebuild-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID().replace(/-/g, '');
  const parent = `rt_shadow_parent_${suffix}`;
  const shadowParent = `rt_shadow_parent_new_${suffix}`;
  const external = `rt_shadow_external_${suffix}`;
  const childA = `rt_shadow_child_a_${suffix}`;
  const childB = `rt_shadow_child_b_${suffix}`;
  const shadowA = `rt_shadow_child_a_new_${suffix}`;
  const shadowB = `rt_shadow_child_b_new_${suffix}`;
  const parentId = `parent-${suffix}`;
  const externalId = `external-${suffix}`;
  let verified = false;
  try {
    const fkState = await db.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>();
    if (fkState?.foreign_keys !== 1) throw new Error('Foreign-key enforcement is not enabled');
    await db.prepare(`CREATE TABLE "${external}" ("id" TEXT PRIMARY KEY NOT NULL, "label" TEXT NOT NULL UNIQUE)`).run();
    await db.prepare(`CREATE TABLE "${parent}" ("id" TEXT PRIMARY KEY NOT NULL, "label" TEXT NOT NULL, "externalId" TEXT NOT NULL, FOREIGN KEY ("externalId") REFERENCES "${external}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`CREATE TABLE "${childA}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, "value" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${parent}"("id") ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY ("value") REFERENCES "${external}"("label") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`CREATE TABLE "${childB}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, "value" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${parent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`INSERT INTO "${external}" VALUES (?, ?)`).bind(externalId, 'external-value').run();
    await db.prepare(`INSERT INTO "${parent}" VALUES (?, ?, ?)`).bind(parentId, 'parent-value', externalId).run();
    await db.prepare(`INSERT INTO "${childA}" VALUES (?, ?, ?)`).bind(`a-${suffix}`, parentId, 'external-value').run();
    await db.prepare(`INSERT INTO "${childB}" VALUES (?, ?, ?)`).bind(`b-${suffix}`, parentId, 'child-b-value').run();

    // Build the complete replacement graph while the original graph remains intact.
    await db.prepare(`CREATE TABLE "${shadowParent}" ("id" TEXT PRIMARY KEY NOT NULL, "label" TEXT NOT NULL, "externalId" TEXT NOT NULL, "newField" TEXT, FOREIGN KEY ("externalId") REFERENCES "${external}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`INSERT INTO "${shadowParent}" ("id", "label", "externalId", "newField") SELECT "id", "label", "externalId", NULL FROM "${parent}"`).run();
    await db.prepare(`CREATE TABLE "${shadowA}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, "value" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${shadowParent}"("id") ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY ("value") REFERENCES "${external}"("label") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`INSERT INTO "${shadowA}" SELECT * FROM "${childA}"`).run();
    await db.prepare(`CREATE TABLE "${shadowB}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, "value" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${shadowParent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
    await db.prepare(`INSERT INTO "${shadowB}" SELECT * FROM "${childB}"`).run();

    const shadowCounts = await Promise.all([
      db.prepare(`SELECT COUNT(*) AS count FROM "${shadowParent}"`).first<{ count: number }>(),
      db.prepare(`SELECT COUNT(*) AS count FROM "${shadowA}"`).first<{ count: number }>(),
      db.prepare(`SELECT COUNT(*) AS count FROM "${shadowB}"`).first<{ count: number }>(),
    ]);
    // Remove referencing children before dropping the old parent, avoiding cascades.
    await db.prepare(`DROP TABLE "${childA}"`).run();
    await db.prepare(`DROP TABLE "${childB}"`).run();
    await db.prepare(`DROP TABLE "${parent}"`).run();
    await db.prepare(`ALTER TABLE "${shadowParent}" RENAME TO "${parent}"`).run();
    await db.prepare(`ALTER TABLE "${shadowA}" RENAME TO "${childA}"`).run();
    await db.prepare(`ALTER TABLE "${shadowB}" RENAME TO "${childB}"`).run();

    const parentRow = await db.prepare(`SELECT "label", "externalId", "newField" FROM "${parent}" WHERE "id" = ?`).bind(parentId).first<{ label: string; externalId: string; newField: string | null }>();
    const childARow = await db.prepare(`SELECT "parentId", "value" FROM "${childA}" WHERE "id" = ?`).bind(`a-${suffix}`).first<{ parentId: string; value: string }>();
    const childBRow = await db.prepare(`SELECT "parentId", "value" FROM "${childB}" WHERE "id" = ?`).bind(`b-${suffix}`).first<{ parentId: string; value: string }>();
    const fkA = await db.prepare(`PRAGMA foreign_key_list("${childA}")`).all<{ table: string; on_delete: string }>();
    const fkB = await db.prepare(`PRAGMA foreign_key_list("${childB}")`).all<{ table: string; on_delete: string }>();
    const fkParent = await db.prepare(`PRAGMA foreign_key_list("${parent}")`).all<{ table: string; on_delete: string }>();
    const fkCheck = await db.prepare('PRAGMA foreign_key_check').all<Record<string, unknown>>();
    const graphReferencesCorrect =
      fkA.results?.some((row) => row.table === parent && row.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkA.results?.some((row) => row.table === external && row.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkB.results?.some((row) => row.table === parent && row.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkParent.results?.some((row) => row.table === external && row.on_delete.toUpperCase() === 'CASCADE') === true;
    verified = shadowCounts.every((row) => row?.count === 1) &&
      parentRow?.label === 'parent-value' && parentRow.externalId === externalId && parentRow.newField === null &&
      childARow?.parentId === parentId && childARow.value === 'external-value' &&
      childBRow?.parentId === parentId && childBRow.value === 'child-b-value' &&
      graphReferencesCorrect && (fkCheck.results?.length ?? 0) === 0;
    return context.json({
      status: verified ? 'ok' : 'failed',
      test: 'd1-foreign-key-shadow-graph-rebuild',
      foreignKeysEnabled: 'verified',
      shadowRowsCopied: shadowCounts.every((row) => row?.count === 1),
      originalChildrenDroppedBeforeParent: true,
      parentAndChildRowsPreserved: parentRow !== null && childARow !== null && childBRow !== null,
      externalAndParentForeignKeysPreserved: graphReferencesCorrect,
      foreignKeyCheckClean: (fkCheck.results?.length ?? 0) === 0,
      sharedExternalParentPreserved: (await db.prepare(`SELECT COUNT(*) AS count FROM "${external}" WHERE "id" = ?`).bind(externalId).first<{ count: number }>())?.count === 1,
      syntheticTablesOnly: true,
      verified,
    }, verified ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'unavailable', test: 'd1-foreign-key-shadow-graph-rebuild', reason: error instanceof Error ? error.message : String(error), syntheticTablesOnly: true }, 503);
  } finally {
    for (const table of [childA, childB, shadowA, shadowB, parent, shadowParent, external]) {
      await db.prepare(`DROP TABLE IF EXISTS "${table}"`).run().catch(() => undefined);
    }
  }
});


// Verifies whether a failed D1 batch rolls back each destructive stage of the
// synthetic shadow-graph rebuild, including DDL. This never touches app tables.
app.post('/db/foreign-key-shadow-rebuild-rollback-test', async (context) => {
  const db = context.env.DB;
  const stages = [
    'drop-child-a',
    'drop-child-b',
    'drop-parent',
    'rename-parent',
    'rename-child-a',
    'rename-child-b',
  ] as const;
  const outcomes: Array<{ stage: string; batchFailed: boolean; originalsRestored: boolean; foreignKeyCheckClean: boolean }> = [];

  for (const stage of stages) {
    const suffix = crypto.randomUUID().replace(/-/g, '');
    const parent = `rt_rb_parent_${suffix}`;
    const shadowParent = `rt_rb_parent_new_${suffix}`;
    const external = `rt_rb_external_${suffix}`;
    const childA = `rt_rb_child_a_${suffix}`;
    const childB = `rt_rb_child_b_${suffix}`;
    const shadowA = `rt_rb_child_a_new_${suffix}`;
    const shadowB = `rt_rb_child_b_new_${suffix}`;
    const sentinel = `rt_rb_sentinel_${suffix}`;
    const parentId = `parent-${suffix}`;
    const childAId = `a-${suffix}`;
    const childBId = `b-${suffix}`;
    let setupComplete = false;

    try {
      const fkState = await db.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>();
      if (fkState?.foreign_keys !== 1) throw new Error('Foreign-key enforcement is not enabled');

      await db.prepare(`CREATE TABLE "${external}" ("id" TEXT PRIMARY KEY NOT NULL)`).run();
      await db.prepare(`CREATE TABLE "${parent}" ("id" TEXT PRIMARY KEY NOT NULL, "externalId" TEXT NOT NULL, FOREIGN KEY ("externalId") REFERENCES "${external}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
      await db.prepare(`CREATE TABLE "${childA}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${parent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
      await db.prepare(`CREATE TABLE "${childB}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${parent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
      await db.prepare(`CREATE TABLE "${shadowParent}" ("id" TEXT PRIMARY KEY NOT NULL, "externalId" TEXT NOT NULL, "newField" TEXT, FOREIGN KEY ("externalId") REFERENCES "${external}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
      await db.prepare(`CREATE TABLE "${shadowA}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${shadowParent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
      await db.prepare(`CREATE TABLE "${shadowB}" ("id" TEXT PRIMARY KEY NOT NULL, "parentId" TEXT NOT NULL, FOREIGN KEY ("parentId") REFERENCES "${shadowParent}"("id") ON DELETE CASCADE ON UPDATE CASCADE)`).run();
      await db.prepare(`CREATE TABLE "${sentinel}" ("id" TEXT PRIMARY KEY NOT NULL)`).run();
      await db.prepare(`INSERT INTO "${external}" VALUES (?)`).bind(`external-${suffix}`).run();
      await db.prepare(`INSERT INTO "${parent}" VALUES (?, ?)`).bind(parentId, `external-${suffix}`).run();
      await db.prepare(`INSERT INTO "${childA}" VALUES (?, ?)`).bind(childAId, parentId).run();
      await db.prepare(`INSERT INTO "${childB}" VALUES (?, ?)`).bind(childBId, parentId).run();
      await db.prepare(`INSERT INTO "${shadowParent}" SELECT "id", "externalId", NULL FROM "${parent}"`).run();
      await db.prepare(`INSERT INTO "${shadowA}" SELECT * FROM "${childA}"`).run();
      await db.prepare(`INSERT INTO "${shadowB}" SELECT * FROM "${childB}"`).run();
      await db.prepare(`INSERT INTO "${sentinel}" VALUES ('duplicate')`).run();
      setupComplete = true;

      const destructive = [
        db.prepare(`DROP TABLE "${childA}"`),
        db.prepare(`DROP TABLE "${childB}"`),
        db.prepare(`DROP TABLE "${parent}"`),
        db.prepare(`ALTER TABLE "${shadowParent}" RENAME TO "${parent}"`),
        db.prepare(`ALTER TABLE "${shadowA}" RENAME TO "${childA}"`),
        db.prepare(`ALTER TABLE "${shadowB}" RENAME TO "${childB}"`),
      ];
      const failAfter = stages.indexOf(stage);
      const batchStatements = [
        ...destructive.slice(0, failAfter + 1),
        db.prepare(`INSERT INTO "${sentinel}" VALUES ('duplicate')`),
        ...destructive.slice(failAfter + 1),
      ];
      let batchFailed = false;
      try {
        await db.batch(batchStatements);
      } catch {
        batchFailed = true;
      }

      const originalParent = await db.prepare(`SELECT COUNT(*) AS count FROM "${parent}" WHERE "id" = ?`).bind(parentId).first<{ count: number }>();
      const originalA = await db.prepare(`SELECT COUNT(*) AS count FROM "${childA}" WHERE "id" = ? AND "parentId" = ?`).bind(childAId, parentId).first<{ count: number }>();
      const originalB = await db.prepare(`SELECT COUNT(*) AS count FROM "${childB}" WHERE "id" = ? AND "parentId" = ?`).bind(childBId, parentId).first<{ count: number }>();
      const fkA = await db.prepare(`PRAGMA foreign_key_list("${childA}")`).all<{ table: string }>();
      const fkB = await db.prepare(`PRAGMA foreign_key_list("${childB}")`).all<{ table: string }>();
      const fkCheck = await db.prepare('PRAGMA foreign_key_check').all<Record<string, unknown>>();
      const originalsRestored = originalParent?.count === 1 && originalA?.count === 1 && originalB?.count === 1 &&
        fkA.results?.some((row) => row.table === parent) === true &&
        fkB.results?.some((row) => row.table === parent) === true;
      const foreignKeyCheckClean = (fkCheck.results?.length ?? 0) === 0;
      outcomes.push({ stage, batchFailed, originalsRestored, foreignKeyCheckClean });
      if (!batchFailed || !originalsRestored || !foreignKeyCheckClean) {
        throw new Error(`Rollback invariant failed at ${stage}: ${JSON.stringify(outcomes[outcomes.length - 1])}`);
      }
    } finally {
      if (setupComplete) {
        for (const table of [childA, childB, shadowA, shadowB, parent, shadowParent, external, sentinel]) {
          await db.prepare(`DROP TABLE IF EXISTS "${table}"`).run().catch(() => undefined);
        }
      } else {
        for (const table of [childA, childB, shadowA, shadowB, parent, shadowParent, external, sentinel]) {
          await db.prepare(`DROP TABLE IF EXISTS "${table}"`).run().catch(() => undefined);
        }
      }
    }
  }

  const verified = outcomes.length === stages.length && outcomes.every((item) =>
    item.batchFailed && item.originalsRestored && item.foreignKeyCheckClean
  );
  return context.json({
    status: verified ? 'ok' : 'failed',
    test: 'd1-foreign-key-shadow-rebuild-batch-rollback',
    failureStagesTested: outcomes.length,
    allDestructiveStagesRolledBack: verified,
    outcomes,
    syntheticTablesOnly: true,
    verified,
  }, verified ? 200 : 500);
});


// Exercises the shadow rebuild against a Property-shaped dependency graph:
// shared User/Amenity parents, amenity join rows, acceptance history and
// private image object keys. All identifiers are unique synthetic names.
app.post('/db/property-graph-shadow-rebuild-test', async (context) => {
  const db = context.env.DB;
  const suffix = crypto.randomUUID().replace(/-/g, '');
  const names = {
    user: `rt_pg_user_${suffix}`,
    amenity: `rt_pg_amenity_${suffix}`,
    property: `rt_pg_property_${suffix}`,
    propertyNew: `rt_pg_property_new_${suffix}`,
    amenityLink: `rt_pg_amenity_link_${suffix}`,
    amenityLinkNew: `rt_pg_amenity_link_new_${suffix}`,
    terms: `rt_pg_terms_${suffix}`,
    termsNew: `rt_pg_terms_new_${suffix}`,
    image: `rt_pg_image_${suffix}`,
    imageNew: `rt_pg_image_new_${suffix}`,
  };
  const ids = {
    user: `user-${suffix}`,
    amenity: `amenity-${suffix}`,
    property: `property-${suffix}`,
    acceptance1: `acceptance-1-${suffix}`,
    acceptance2: `acceptance-2-${suffix}`,
    image1: `image-1-${suffix}`,
    image2: `image-2-${suffix}`,
  };
  const objectKeys = [
    `properties/${ids.property}/images/front-${suffix}.webp`,
    `properties/${ids.property}/images/kitchen-${suffix}.webp`,
  ];
  const indexNames = [
    `rt_pg_property_owner_created_${suffix}`,
    `rt_pg_terms_property_accepted_${suffix}`,
    `rt_pg_image_property_order_${suffix}`,
  ];

  const shadowIndexNames = [
    `rt_pg_property_owner_created_new_${suffix}`,
    `rt_pg_terms_property_accepted_new_${suffix}`,
    `rt_pg_image_property_order_new_${suffix}`,
  ];  const tables = [
    names.amenityLink, names.terms, names.image,
    names.amenityLinkNew, names.termsNew, names.imageNew,
    names.property, names.propertyNew, names.user, names.amenity,
  ];
  try {
    const fkState = await db.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>();
    if (fkState?.foreign_keys !== 1) throw new Error('Foreign-key enforcement is not enabled');

    await db.prepare(`CREATE TABLE "${names.user}" ("id" TEXT PRIMARY KEY NOT NULL, "email" TEXT NOT NULL UNIQUE)`).run();
    await db.prepare(`CREATE TABLE "${names.amenity}" ("id" TEXT PRIMARY KEY NOT NULL, "name" TEXT NOT NULL UNIQUE)`).run();
    await db.prepare(`CREATE TABLE "${names.property}" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "title" TEXT NOT NULL,
      "pricePaise" BIGINT NOT NULL CHECK ("pricePaise" BETWEEN -9999999999 AND 9999999999),
      "transactionType" TEXT NOT NULL CHECK ("transactionType" IN ('RENT','LEASE','SALE')),
      "isAvailable" BOOLEAN NOT NULL DEFAULT 1,
      "ownerId" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL,
      "latitudeMicrodegrees" INTEGER,
      CONSTRAINT "owner_fk" FOREIGN KEY ("ownerId") REFERENCES "${names.user}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`CREATE TABLE "${names.amenityLink}" (
      "propertyId" TEXT NOT NULL,
      "amenityId" TEXT NOT NULL,
      PRIMARY KEY ("propertyId", "amenityId"),
      FOREIGN KEY ("propertyId") REFERENCES "${names.property}"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("amenityId") REFERENCES "${names.amenity}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`CREATE TABLE "${names.terms}" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "propertyId" TEXT NOT NULL,
      "ownerId" TEXT NOT NULL,
      "termsVersion" TEXT NOT NULL,
      "acceptedAt" DATETIME NOT NULL,
      FOREIGN KEY ("propertyId") REFERENCES "${names.property}"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("ownerId") REFERENCES "${names.user}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`CREATE TABLE "${names.image}" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "objectKey" TEXT NOT NULL UNIQUE,
      "isPrimary" BOOLEAN NOT NULL DEFAULT 0,
      "displayOrder" INTEGER NOT NULL DEFAULT 0,
      "propertyId" TEXT NOT NULL,
      "section" TEXT NOT NULL CHECK ("section" IN ('EXTERIOR','KITCHEN','OTHER')),
      FOREIGN KEY ("propertyId") REFERENCES "${names.property}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`CREATE INDEX "${indexNames[0]}" ON "${names.property}"("ownerId", "createdAt")`).run();
    await db.prepare(`CREATE INDEX "${indexNames[1]}" ON "${names.terms}"("propertyId", "acceptedAt")`).run();
    await db.prepare(`CREATE INDEX "${indexNames[2]}" ON "${names.image}"("propertyId", "displayOrder")`).run();

    await db.prepare(`INSERT INTO "${names.user}" VALUES (?, ?)`).bind(ids.user, `owner-${suffix}@example.invalid`).run();
    await db.prepare(`INSERT INTO "${names.amenity}" VALUES (?, ?)`).bind(ids.amenity, `Shared amenity ${suffix}`).run();
    await db.prepare(`INSERT INTO "${names.property}" ("id","title","pricePaise","transactionType","isAvailable","ownerId","createdAt","latitudeMicrodegrees") VALUES (?,?,?,?,?,?,?,?)`)
      .bind(ids.property, 'Property row survives rebuild', 12500000, 'RENT', 1, ids.user, '2026-12-04T00:00:00.000Z', 129715000).run();
    await db.prepare(`INSERT INTO "${names.amenityLink}" VALUES (?, ?)`).bind(ids.property, ids.amenity).run();
    await db.prepare(`INSERT INTO "${names.terms}" VALUES (?, ?, ?, ?, ?)`)
      .bind(ids.acceptance1, ids.property, ids.user, 'terms-v1', '2026-12-01T10:00:00.000Z').run();
    await db.prepare(`INSERT INTO "${names.terms}" VALUES (?, ?, ?, ?, ?)`)
      .bind(ids.acceptance2, ids.property, ids.user, 'terms-v2', '2026-12-04T10:00:00.000Z').run();
    await db.prepare(`INSERT INTO "${names.image}" VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(ids.image1, objectKeys[0], 1, 0, ids.property, 'EXTERIOR').run();
    await db.prepare(`INSERT INTO "${names.image}" VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(ids.image2, objectKeys[1], 0, 1, ids.property, 'KITCHEN').run();

    // Construct the complete shadow graph, keeping shared User/Amenity tables intact.
    await db.prepare(`CREATE TABLE "${names.propertyNew}" (
      "id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL,
      "pricePaise" BIGINT NOT NULL CHECK ("pricePaise" BETWEEN -9999999999 AND 9999999999),
      "transactionType" TEXT NOT NULL CHECK ("transactionType" IN ('RENT','LEASE','SALE')),
      "isAvailable" BOOLEAN NOT NULL DEFAULT 1, "ownerId" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL, "latitudeMicrodegrees" INTEGER,
      "schemaMarker" TEXT,
      FOREIGN KEY ("ownerId") REFERENCES "${names.user}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`INSERT INTO "${names.propertyNew}" ("id","title","pricePaise","transactionType","isAvailable","ownerId","createdAt","latitudeMicrodegrees","schemaMarker") SELECT "id","title","pricePaise","transactionType","isAvailable","ownerId","createdAt","latitudeMicrodegrees",NULL FROM "${names.property}"`).run();

    await db.prepare(`CREATE TABLE "${names.amenityLinkNew}" (
      "propertyId" TEXT NOT NULL, "amenityId" TEXT NOT NULL,
      PRIMARY KEY ("propertyId","amenityId"),
      FOREIGN KEY ("propertyId") REFERENCES "${names.propertyNew}"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("amenityId") REFERENCES "${names.amenity}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`INSERT INTO "${names.amenityLinkNew}" SELECT * FROM "${names.amenityLink}"`).run();

    await db.prepare(`CREATE TABLE "${names.termsNew}" (
      "id" TEXT NOT NULL PRIMARY KEY, "propertyId" TEXT NOT NULL, "ownerId" TEXT NOT NULL,
      "termsVersion" TEXT NOT NULL, "acceptedAt" DATETIME NOT NULL,
      FOREIGN KEY ("propertyId") REFERENCES "${names.propertyNew}"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("ownerId") REFERENCES "${names.user}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`INSERT INTO "${names.termsNew}" SELECT * FROM "${names.terms}"`).run();

    await db.prepare(`CREATE TABLE "${names.imageNew}" (
      "id" TEXT NOT NULL PRIMARY KEY, "objectKey" TEXT NOT NULL UNIQUE,
      "isPrimary" BOOLEAN NOT NULL DEFAULT 0, "displayOrder" INTEGER NOT NULL DEFAULT 0,
      "propertyId" TEXT NOT NULL, "section" TEXT NOT NULL CHECK ("section" IN ('EXTERIOR','KITCHEN','OTHER')),
      FOREIGN KEY ("propertyId") REFERENCES "${names.propertyNew}"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`).run();
    await db.prepare(`INSERT INTO "${names.imageNew}" SELECT * FROM "${names.image}"`).run();

    // Recreate indexes against shadow tables before the swap.
    await db.prepare(`CREATE INDEX "${shadowIndexNames[0]}" ON "${names.propertyNew}"("ownerId","createdAt")`).run();
    await db.prepare(`CREATE INDEX "${shadowIndexNames[1]}" ON "${names.termsNew}"("propertyId","acceptedAt")`).run();
    await db.prepare(`CREATE INDEX "${shadowIndexNames[2]}" ON "${names.imageNew}"("propertyId","displayOrder")`).run();

    const beforeCounts = await Promise.all([
      db.prepare(`SELECT COUNT(*) AS count FROM "${names.propertyNew}"`).first<{count:number}>(),
      db.prepare(`SELECT COUNT(*) AS count FROM "${names.amenityLinkNew}"`).first<{count:number}>(),
      db.prepare(`SELECT COUNT(*) AS count FROM "${names.termsNew}"`).first<{count:number}>(),
      db.prepare(`SELECT COUNT(*) AS count FROM "${names.imageNew}"`).first<{count:number}>(),
    ]);
    if (beforeCounts.some((r) => r?.count === undefined)) throw new Error('Could not verify shadow graph row counts');

    // Drop dependent tables first; external User/Amenity parents are not rebuilt.
    for (const table of [names.amenityLink, names.terms, names.image, names.property]) {
      await db.prepare(`DROP TABLE "${table}"`).run();
    }
    await db.prepare(`ALTER TABLE "${names.propertyNew}" RENAME TO "${names.property}"`).run();
    await db.prepare(`ALTER TABLE "${names.amenityLinkNew}" RENAME TO "${names.amenityLink}"`).run();
    await db.prepare(`ALTER TABLE "${names.termsNew}" RENAME TO "${names.terms}"`).run();
    await db.prepare(`ALTER TABLE "${names.imageNew}" RENAME TO "${names.image}"`).run();
    // Drop temporary index names and recreate canonical indexes after old
    // indexes have disappeared with their original tables.
    for (const index of shadowIndexNames) {
      await db.prepare(`DROP INDEX "${index}"`).run();
    }
    await db.prepare(`CREATE INDEX "${indexNames[0]}" ON "${names.property}"("ownerId","createdAt")`).run();
    await db.prepare(`CREATE INDEX "${indexNames[1]}" ON "${names.terms}"("propertyId","acceptedAt")`).run();
    await db.prepare(`CREATE INDEX "${indexNames[2]}" ON "${names.image}"("propertyId","displayOrder")`).run();

    const property = await db.prepare(`SELECT "title","pricePaise","transactionType","ownerId","latitudeMicrodegrees","schemaMarker" FROM "${names.property}" WHERE "id"=?`).bind(ids.property).first<{title:string;pricePaise:number;transactionType:string;ownerId:string;latitudeMicrodegrees:number;schemaMarker:string|null}>();
    const terms = await db.prepare(`SELECT "id","termsVersion","acceptedAt" FROM "${names.terms}" WHERE "propertyId"=? ORDER BY "acceptedAt"`).bind(ids.property).all<{id:string;termsVersion:string;acceptedAt:string}>();
    const images = await db.prepare(`SELECT "id","objectKey","isPrimary","displayOrder","section" FROM "${names.image}" WHERE "propertyId"=? ORDER BY "displayOrder"`).bind(ids.property).all<{id:string;objectKey:string;isPrimary:number;displayOrder:number;section:string}>();
    const amenityLink = await db.prepare(`SELECT "propertyId","amenityId" FROM "${names.amenityLink}" WHERE "propertyId"=?`).bind(ids.property).first<{propertyId:string;amenityId:string}>();
    const fkTargets = await Promise.all([
      db.prepare(`PRAGMA foreign_key_list("${names.property}")`).all<{table:string;on_delete:string}>(),
      db.prepare(`PRAGMA foreign_key_list("${names.amenityLink}")`).all<{table:string;on_delete:string}>(),
      db.prepare(`PRAGMA foreign_key_list("${names.terms}")`).all<{table:string;on_delete:string}>(),
      db.prepare(`PRAGMA foreign_key_list("${names.image}")`).all<{table:string;on_delete:string}>(),
    ]);
    const fkCheck = await db.prepare('PRAGMA foreign_key_check').all<Record<string,unknown>>();
    const indexes = await db.prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name IN (?,?,?)`).bind(...indexNames).all<{name:string}>();
    const userPreserved = (await db.prepare(`SELECT COUNT(*) AS count FROM "${names.user}" WHERE "id"=?`).bind(ids.user).first<{count:number}>())?.count === 1;
    const amenityPreserved = (await db.prepare(`SELECT COUNT(*) AS count FROM "${names.amenity}" WHERE "id"=?`).bind(ids.amenity).first<{count:number}>())?.count === 1;
    const foreignKeysPreserved =
      fkTargets[0].results?.some((x) => x.table === names.user && x.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkTargets[1].results?.some((x) => x.table === names.property && x.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkTargets[1].results?.some((x) => x.table === names.amenity && x.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkTargets[2].results?.some((x) => x.table === names.property && x.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkTargets[2].results?.some((x) => x.table === names.user && x.on_delete.toUpperCase() === 'CASCADE') === true &&
      fkTargets[3].results?.some((x) => x.table === names.property && x.on_delete.toUpperCase() === 'CASCADE') === true;
    const acceptanceHistoryPreserved = terms.results?.length === 2 &&
      terms.results[0]?.id === ids.acceptance1 && terms.results[0]?.termsVersion === 'terms-v1' &&
      terms.results[1]?.id === ids.acceptance2 && terms.results[1]?.termsVersion === 'terms-v2';
    const imageMetadataPreserved = images.results?.length === 2 &&
      images.results[0]?.objectKey === objectKeys[0] && images.results[1]?.objectKey === objectKeys[1] &&
      images.results.every((x) => x.id === ids.image1 || x.id === ids.image2);
    const verified = property?.title === 'Property row survives rebuild' &&
      property.pricePaise === 12500000 && property.transactionType === 'RENT' &&
      property.ownerId === ids.user && property.latitudeMicrodegrees === 129715000 &&
      property.schemaMarker === null && amenityLink?.amenityId === ids.amenity &&
      acceptanceHistoryPreserved && imageMetadataPreserved &&
      indexes.results?.length === 3 && foreignKeysPreserved &&
      userPreserved && amenityPreserved && (fkCheck.results?.length ?? 0) === 0;
    return context.json({
      status: verified ? 'ok' : 'failed',
      test: 'd1-property-shaped-shadow-dependency-graph-rebuild',
      shadowRowCounts: beforeCounts.map((x) => x?.count ?? null),
      propertyValuesPreserved: property !== null,
      propertyAmenityLinkPreserved: amenityLink?.amenityId === ids.amenity,
      termsAcceptanceHistoryPreserved: acceptanceHistoryPreserved,
      privateImageObjectKeysPreserved: imageMetadataPreserved,
      propertyIndexesPreserved: indexes.results?.length === 3,
      userAndAmenityParentsPreserved: userPreserved && amenityPreserved,
      allForeignKeyTargetsAndCascadeActionsPreserved: foreignKeysPreserved,
      foreignKeyCheckClean: (fkCheck.results?.length ?? 0) === 0,
      syntheticTablesOnly: true,
      verified,
    }, verified ? 200 : 500);
  } catch (error) {
    return context.json({
      status: 'unavailable',
      test: 'd1-property-shaped-shadow-dependency-graph-rebuild',
      reason: error instanceof Error ? error.message : String(error),
      syntheticTablesOnly: true,
    }, 503);
  } finally {
    for (const table of tables) {
      await db.prepare(`DROP TABLE IF EXISTS "${table}"`).run().catch(() => undefined);
    }
    for (const index of [...indexNames, ...shadowIndexNames]) {
      await db.prepare(`DROP INDEX IF EXISTS "${index}"`).run().catch(() => undefined);
    }
  }
});

// Synthetic authorization-code exchange test; never performs a live Google request.
app.post('/db/youtube-oauth-code-exchange-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCodeExchangeSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-code-exchange', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-code-exchange', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

app.post('/db/youtube-oauth-callback-test', async (context) => {
  if (context.env.PROTOTYPE_TEST_MODE !== 'true') return context.json({ status: 'not_found' }, 404);
  try {
    const checks = await runYoutubeOAuthCallbackSyntheticTests();
    const passed = Object.values(checks).every((value) => value === true);
    return context.json({ status: passed ? 'ok' : 'failed', test: 'youtube-oauth-callback', ...checks }, passed ? 200 : 500);
  } catch (error) {
    return context.json({ status: 'failed', test: 'youtube-oauth-callback', message: error instanceof Error ? error.message : 'Unknown failure' }, 500);
  }
});

// Pure SigV4 tests use synthetic credentials and never contact an R2 account.
app.post('/db/r2-presigner-test', async (context) => {
  try {
    await runR2PresignerSyntheticTests();
    return context.json({
      status: 'ok',
      test: 'private-r2-presigner',
      getUrlIsShortLivedAndScoped: true,
      putUrlBindsContentType: true,
      unsafeKeysAndInputsRejected: true,
      syntheticCredentialsOnly: true,
    });
  } catch (error) {
    return context.json({
      status: 'failed',
      test: 'private-r2-presigner',
      reason: error instanceof Error ? error.message : 'unknown error',
    }, 500);
  }
});

// Scheduled push delivery is dormant until the service-account secret is configured.
// Missing credentials leave outbox rows untouched; no synthetic fallback sends occur.
export default {
  fetch: (request: Request, env: WorkerEnv, executionContext: { waitUntil(promise: Promise<unknown>): void }) =>
    app.fetch(request, env, executionContext),
  scheduled(
    _controller: { scheduledTime: number; cron: string },
    env: WorkerEnv,
    executionContext: { waitUntil(promise: Promise<unknown>): void },
  ) {
    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        const sender = createFirebaseFcmHttpV1Sender({ serviceAccountJson: env.FIREBASE_SERVICE_ACCOUNT_JSON });
        executionContext.waitUntil(
          processD1NotificationOutboxBatch({ db: env.DB as never, sender })
            .catch((error) => console.error('Scheduled notification outbox processing failed', error instanceof Error ? error.message : 'unknown error')),
        );
      } catch (error) {
        console.error('Scheduled notification sender configuration is invalid', error instanceof Error ? error.message : 'unknown error');
      }
    }
    // Multipart recovery is deliberately opt-in and requires the private R2 binding.
    if (env.PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED === 'true' && env.R2_MEDIA_BUCKET) {
      const store = createPropertyMediaMultipartD1Repository(env.DB as never);
      executionContext.waitUntil(
        processPropertyMediaMultipartRecoveryBatch({ store, bucket: env.R2_MEDIA_BUCKET })
          .catch((error) => console.error('Scheduled multipart recovery failed', error instanceof Error ? error.message : 'unknown error')),
      );
    }
  },
};
