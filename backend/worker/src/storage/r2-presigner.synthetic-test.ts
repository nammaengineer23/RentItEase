import { createR2PresignedDeleteUrl, createR2PresignedGetUrl, createR2PresignedPutUrl } from './r2-presigner';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function verifyDeleteSignature(url: URL, secretAccessKey: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const awsEncode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    '%' + character.charCodeAt(0).toString(16).toUpperCase()
  );
  const date = url.searchParams.get('X-Amz-Date') ?? '';
  const dateStamp = date.slice(0, 8);
  const credential = url.searchParams.get('X-Amz-Credential') ?? '';
  const scope = credential.split('/').slice(1).join('/');
  const query = Array.from(url.searchParams.entries())
    .filter(([key]) => key !== 'X-Amz-Signature')
    .map(([key, value]) => [awsEncode(key), awsEncode(value)] as const)
    .sort(([keyA, valueA], [keyB, valueB]) =>
      keyA < keyB ? -1 : keyA > keyB ? 1 : valueA < valueB ? -1 : valueA > valueB ? 1 : 0
    )
    .map(([key, value]) => key + '=' + value)
    .join('&');
  const canonicalRequest = [
    'DELETE', url.pathname, query, 'host:' + url.host + '\\n', 'host', 'UNSIGNED-PAYLOAD',
  ].join('\\n');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(canonicalRequest));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, hash].join('\\n');
  const hmac = async (key: ArrayBuffer | Uint8Array, value: string) => {
    const cryptoKey = await crypto.subtle.importKey(
      'raw', key instanceof Uint8Array ? key : new Uint8Array(key),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    );
    return crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(value));
  };
  const dateKey = await hmac(encoder.encode('AWS4' + secretAccessKey), dateStamp);
  const regionKey = await hmac(dateKey, 'auto');
  const serviceKey = await hmac(regionKey, 's3');
  const signingKey = await hmac(serviceKey, 'aws4_request');
  const signature = Array.from(new Uint8Array(await hmac(signingKey, stringToSign)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  return signature === url.searchParams.get('X-Amz-Signature');
}

const config = {
  endpoint: 'https://account-id.r2.cloudflarestorage.com',
  bucket: 'rentitease-private-media',
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key',
};

export async function runR2PresignerSyntheticTests(): Promise<void> {
  const now = new Date('2026-12-07T12:00:00.000Z');
  const key = 'properties/property-123/images/front.webp';
  const getUrl = await createR2PresignedGetUrl(config, key, { now });
  const parsedGet = new URL(getUrl);
  assert(parsedGet.protocol === 'https:', 'GET URL must use HTTPS');
  assert(parsedGet.pathname === '/' + config.bucket + '/' + key, 'GET URL must be scoped to the exact private object');
  assert(parsedGet.searchParams.get('X-Amz-Expires') === '300', 'GET URL must default to five-minute expiry');
  assert(parsedGet.searchParams.get('X-Amz-Signature')?.length === 64, 'GET URL must include a SigV4 signature');

  const put = await createR2PresignedPutUrl(config, key, 'image/webp', { now });
  const parsedPut = new URL(put.url);
  assert(parsedPut.searchParams.get('X-Amz-SignedHeaders') === 'content-type%3Bhost' ||
    parsedPut.searchParams.get('X-Amz-SignedHeaders') === 'content-type;host',
    'PUT URL must bind the content type header');
  assert(put.headers['Content-Type'] === 'image/webp', 'PUT response must provide the signed content type');
  assert(parsedPut.searchParams.get('X-Amz-Expires') === '300', 'PUT URL must default to five-minute expiry');

  const deleteUrl = await createR2PresignedDeleteUrl(config, key, { now });
  const parsedDelete = new URL(deleteUrl);
  assert(parsedDelete.protocol === 'https:', 'DELETE URL must use HTTPS');
  assert(parsedDelete.pathname === '/' + config.bucket + '/' + key, 'DELETE URL must target exactly one private object');
  assert(parsedDelete.searchParams.get('X-Amz-Expires') === '60', 'DELETE URL must default to one-minute expiry');
  assert(parsedDelete.searchParams.get('X-Amz-Signature')?.length === 64, 'DELETE URL must include a SigV4 signature');
  assert(await verifyDeleteSignature(parsedDelete, config.secretAccessKey), 'DELETE URL must contain a valid SigV4 signature');

  const invalidCases: Array<() => Promise<unknown>> = [
    () => createR2PresignedPutUrl(config, 'properties/../private.webp', 'image/webp', { now }),
    () => createR2PresignedPutUrl(config, key, 'text/html', { now }),
    () => createR2PresignedPutUrl(config, key, 'image/webp', { now, expiresInSeconds: 901 }),
    () => createR2PresignedDeleteUrl(config, 'properties/../private.webp', { now }),
    () => createR2PresignedDeleteUrl(config, key, { now, expiresInSeconds: 301 }),
    () => createR2PresignedDeleteUrl({ ...config, endpoint: 'http://insecure.example' }, key, { now }),
    () => createR2PresignedGetUrl({ ...config, endpoint: 'http://insecure.example' }, key, { now }),
  ];
  for (const run of invalidCases) {
    let rejected = false;
    try { await run(); } catch { rejected = true; }
    assert(rejected, 'Unsafe R2 signing input must be rejected');
  }
}
