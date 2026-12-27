export interface R2PresignConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface R2PresignOptions {
  expiresInSeconds?: number;
  now?: Date;
}

const encoder = new TextEncoder();

function assertObjectKey(objectKey: string): void {
  if (
    !objectKey.startsWith('properties/') ||
    objectKey.startsWith('/') ||
    objectKey.includes('\\') ||
    objectKey.includes('//') ||
    objectKey.split('/').some((part) => !part || part === '.' || part === '..') ||
    /[\u0000-\u001f\u007f]/.test(objectKey)
  ) {
    throw new Error('Invalid private property-media object key');
  }
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    '%' + character.charCodeAt(0).toString(16).toUpperCase()
  );
}

function toAmzDate(date: Date): { timestamp: string; date: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { timestamp: iso, date: iso.slice(0, 8) };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

async function hmac(key: ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key instanceof Uint8Array ? key : new Uint8Array(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(value));
}

function canonicalQuery(entries: Array<[string, string]>): string {
  return entries
    .map(([key, value]) => [awsEncode(key), awsEncode(value)] as const)
    .sort(([keyA, valueA], [keyB, valueB]) =>
      keyA < keyB ? -1 : keyA > keyB ? 1 : valueA < valueB ? -1 : valueA > valueB ? 1 : 0
    )
    .map(([key, value]) => key + '=' + value)
    .join('&');
}

/**
 * Creates a short-lived S3-compatible GET URL for a private R2 object.
 * Callers must authorize the parent property before invoking this function.
 */
export async function createR2PresignedGetUrl(
  config: R2PresignConfig,
  objectKey: string,
  options: R2PresignOptions = {},
): Promise<string> {
  const expiresInSeconds = options.expiresInSeconds ?? 300;
  const now = options.now ?? new Date();

  assertObjectKey(objectKey);
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > 900) {
    throw new Error('R2 signed URL expiry must be between 1 and 900 seconds');
  }
  if (!config.accessKeyId || !config.secretAccessKey || !config.bucket) {
    throw new Error('R2 signing credentials and bucket are required');
  }

  const endpoint = new URL(config.endpoint);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.pathname !== '/' && endpoint.pathname !== '')
  ) {
    throw new Error('R2 S3 endpoint must be an HTTPS origin');
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket)) {
    throw new Error('Invalid R2 bucket name');
  }

  const parts = toAmzDate(now);
  const region = 'auto';
  const service = 's3';
  const scope = parts.date + '/' + region + '/' + service + '/aws4_request';
  const host = endpoint.host;
  const canonicalUri = '/' + awsEncode(config.bucket) + '/' +
    objectKey.split('/').map(awsEncode).join('/');
  const query = canonicalQuery([
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', config.accessKeyId + '/' + scope],
    ['X-Amz-Date', parts.timestamp],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ]);
  const canonicalRequest = [
    'GET',
    canonicalUri,
    query,
    'host:' + host + '\n',
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    parts.timestamp,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const dateKey = await hmac(encoder.encode('AWS4' + config.secretAccessKey), parts.date);
  const regionKey = await hmac(dateKey, region);
  const serviceKey = await hmac(regionKey, service);
  const signingKey = await hmac(serviceKey, 'aws4_request');
  const signatureBytes = new Uint8Array(await hmac(signingKey, stringToSign));
  const signature = Array.from(signatureBytes, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');

  return endpoint.origin + canonicalUri + '?' + query + '&X-Amz-Signature=' + signature;
}


/**
 * Creates a short-lived S3-compatible PUT URL for a private R2 object.
 * The caller must authorize the property owner/admin and constrain objectKey
 * to that property's generated media prefix before calling this function.
 * The returned Content-Type header is part of the signature and must be sent
 * unchanged by the uploading client.
 */
export async function createR2PresignedPutUrl(
  config: R2PresignConfig,
  objectKey: string,
  contentType: string,
  options: R2PresignOptions = {},
): Promise<{ url: string; headers: { 'Content-Type': string } }> {
  const expiresInSeconds = options.expiresInSeconds ?? 300;
  const now = options.now ?? new Date();
  const allowedTypes = new Set([
    'image/jpeg', 'image/png', 'image/webp',
    'video/mp4', 'video/quicktime', 'video/x-m4v',
  ]);

  assertObjectKey(objectKey);
  if (!allowedTypes.has(contentType)) {
    throw new Error('Unsupported private property-media content type');
  }
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > 900) {
    throw new Error('R2 signed URL expiry must be between 1 and 900 seconds');
  }
  if (!config.accessKeyId || !config.secretAccessKey || !config.bucket) {
    throw new Error('R2 signing credentials and bucket are required');
  }

  const endpoint = new URL(config.endpoint);
  if (
    endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
    endpoint.search || endpoint.hash ||
    (endpoint.pathname !== '/' && endpoint.pathname !== '')
  ) {
    throw new Error('R2 S3 endpoint must be an HTTPS origin');
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket)) {
    throw new Error('Invalid R2 bucket name');
  }

  const parts = toAmzDate(now);
  const region = 'auto';
  const service = 's3';
  const scope = parts.date + '/' + region + '/' + service + '/aws4_request';
  const host = endpoint.host;
  const canonicalUri = '/' + awsEncode(config.bucket) + '/' +
    objectKey.split('/').map(awsEncode).join('/');
  const signedHeaders = 'content-type;host';
  const query = canonicalQuery([
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', config.accessKeyId + '/' + scope],
    ['X-Amz-Date', parts.timestamp],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ]);
  const canonicalHeaders = 'content-type:' + contentType + '\n' + 'host:' + host + '\n';
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    query,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    parts.timestamp,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const dateKey = await hmac(encoder.encode('AWS4' + config.secretAccessKey), parts.date);
  const regionKey = await hmac(dateKey, region);
  const serviceKey = await hmac(regionKey, service);
  const signingKey = await hmac(serviceKey, 'aws4_request');
  const signatureBytes = new Uint8Array(await hmac(signingKey, stringToSign));
  const signature = Array.from(signatureBytes, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');

  return {
    url: endpoint.origin + canonicalUri + '?' + query + '&X-Amz-Signature=' + signature,
    headers: { 'Content-Type': contentType },
  };
}


/**
 * Creates a short-lived S3-compatible DELETE URL for one private R2 object.
 * Callers must hold a live cleanup lease and revalidate that the object is
 * unreferenced immediately before using this URL.
 */
export async function createR2PresignedDeleteUrl(
  config: R2PresignConfig,
  objectKey: string,
  options: R2PresignOptions = {},
): Promise<string> {
  const expiresInSeconds = options.expiresInSeconds ?? 60;
  const now = options.now ?? new Date();

  assertObjectKey(objectKey);
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > 300) {
    throw new Error('R2 delete URL expiry must be between 1 and 300 seconds');
  }
  if (!config.accessKeyId || !config.secretAccessKey || !config.bucket) {
    throw new Error('R2 signing credentials and bucket are required');
  }

  const endpoint = new URL(config.endpoint);
  if (
    endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
    endpoint.search || endpoint.hash ||
    (endpoint.pathname !== '/' && endpoint.pathname !== '')
  ) {
    throw new Error('R2 S3 endpoint must be an HTTPS origin');
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket)) {
    throw new Error('Invalid R2 bucket name');
  }

  const parts = toAmzDate(now);
  const region = 'auto';
  const service = 's3';
  const scope = parts.date + '/' + region + '/' + service + '/aws4_request';
  const host = endpoint.host;
  const canonicalUri = '/' + awsEncode(config.bucket) + '/' +
    objectKey.split('/').map(awsEncode).join('/');
  const query = canonicalQuery([
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', config.accessKeyId + '/' + scope],
    ['X-Amz-Date', parts.timestamp],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ]);
  const canonicalRequest = [
    'DELETE',
    canonicalUri,
    query,
    'host:' + host + '\\n',
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    parts.timestamp,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\\n');

  const dateKey = await hmac(encoder.encode('AWS4' + config.secretAccessKey), parts.date);
  const regionKey = await hmac(dateKey, region);
  const serviceKey = await hmac(regionKey, service);
  const signingKey = await hmac(serviceKey, 'aws4_request');
  const signatureBytes = new Uint8Array(await hmac(signingKey, stringToSign));
  const signature = Array.from(signatureBytes, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');

  return endpoint.origin + canonicalUri + '?' + query + '&X-Amz-Signature=' + signature;
}
