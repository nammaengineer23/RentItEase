import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

export interface PropertyMediaR2Environment {
  R2_MEDIA_BUCKET?: PropertyMediaR2Bucket;
  R2_S3_ENDPOINT?: string;
  R2_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED?: string;
}

export interface PropertyMediaR2Readiness {
  multipartBindingReady: boolean;
  signedUrlSigningReady: boolean;
  recoveryEnabled: boolean;
  privateMediaReady: boolean;
  issues: string[];
}

/** Checks configuration shape only; it never calls R2 or exposes credential values. */
export function inspectPropertyMediaR2Readiness(
  env: PropertyMediaR2Environment,
): PropertyMediaR2Readiness {
  const issues: string[] = [];
  const bucket = env.R2_MEDIA_BUCKET;
  const multipartBindingReady = !!bucket &&
    typeof bucket.createMultipartUpload === 'function' &&
    typeof bucket.resumeMultipartUpload === 'function' &&
    typeof bucket.head === 'function';
  if (!multipartBindingReady) issues.push('R2_MEDIA_BUCKET binding is missing or incomplete');

  let endpointReady = false;
  try {
    const endpoint = new URL(env.R2_S3_ENDPOINT ?? '');
    endpointReady = endpoint.protocol === 'https:' && !endpoint.username &&
      !endpoint.password && !endpoint.search && !endpoint.hash &&
      (endpoint.pathname === '/' || endpoint.pathname === '');
  } catch {
    endpointReady = false;
  }
  if (!endpointReady) issues.push('R2_S3_ENDPOINT must be an HTTPS origin');

  const bucketNameReady = !!env.R2_BUCKET_NAME &&
    /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(env.R2_BUCKET_NAME);
  if (!bucketNameReady) issues.push('R2_BUCKET_NAME is missing or invalid');
  const signingCredentialsReady = !!env.R2_ACCESS_KEY_ID && !!env.R2_SECRET_ACCESS_KEY;
  if (!signingCredentialsReady) issues.push('R2 S3 signing credentials are incomplete');

  const signedUrlSigningReady = endpointReady && bucketNameReady && signingCredentialsReady;
  const recoveryEnabled = env.PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED === 'true';
  return {
    multipartBindingReady,
    signedUrlSigningReady,
    recoveryEnabled,
    privateMediaReady: multipartBindingReady && signedUrlSigningReady,
    issues,
  };
}
