import { inspectPropertyMediaR2Readiness } from './property-media-r2-config';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

const fakeBucket: PropertyMediaR2Bucket = {
  createMultipartUpload: async (key) => ({
    key, uploadId: 'synthetic-upload',
    uploadPart: async (partNumber) => ({ partNumber, etag: 'synthetic-etag' }),
    complete: async () => ({ key, size: 1, httpEtag: 'synthetic-etag' }),
    abort: async () => undefined,
  }),
  resumeMultipartUpload: (key, uploadId) => ({
    key, uploadId,
    uploadPart: async (partNumber) => ({ partNumber, etag: 'synthetic-etag' }),
    complete: async () => ({ key, size: 1, httpEtag: 'synthetic-etag' }),
    abort: async () => undefined,
  }),
  head: async () => null,
};

export function runPropertyMediaR2ConfigSyntheticTests(): Record<string, boolean> {
  const configured = {
    R2_MEDIA_BUCKET: fakeBucket,
    R2_S3_ENDPOINT: 'https://example-account.r2.cloudflarestorage.com',
    R2_BUCKET_NAME: 'rentitease-staging-media',
    R2_ACCESS_KEY_ID: 'synthetic-access-key',
    R2_SECRET_ACCESS_KEY: 'synthetic-secret-key',
    PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED: 'false',
  };
  const ready = inspectPropertyMediaR2Readiness(configured);
  const missingBinding = inspectPropertyMediaR2Readiness({ ...configured, R2_MEDIA_BUCKET: undefined });
  const badEndpoint = inspectPropertyMediaR2Readiness({ ...configured, R2_S3_ENDPOINT: 'http://localhost:9000' });
  const missingCredentials = inspectPropertyMediaR2Readiness({
    ...configured, R2_ACCESS_KEY_ID: undefined, R2_SECRET_ACCESS_KEY: undefined,
  });
  const recoveryOptIn = inspectPropertyMediaR2Readiness({
    ...configured, PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED: 'true',
  });
  return {
    completePrivateMediaConfigIsReady: ready.privateMediaReady && ready.multipartBindingReady &&
      ready.signedUrlSigningReady && !ready.recoveryEnabled,
    missingBindingFailsClosed: !missingBinding.multipartBindingReady && !missingBinding.privateMediaReady,
    nonHttpsEndpointFailsClosed: !badEndpoint.signedUrlSigningReady && !badEndpoint.privateMediaReady,
    missingSigningCredentialsFailsClosed: !missingCredentials.signedUrlSigningReady &&
      !missingCredentials.privateMediaReady,
    recoveryRequiresExplicitOptIn: !ready.recoveryEnabled && recoveryOptIn.recoveryEnabled,
    readinessContainsNoCredentialValues: !JSON.stringify(ready).includes('synthetic-secret-key') &&
      !JSON.stringify(ready).includes('synthetic-access-key'),
  };
}
