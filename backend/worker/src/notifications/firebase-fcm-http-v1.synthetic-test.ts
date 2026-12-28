import {
  createFirebaseFcmHttpV1Sender,
  resetFirebaseFcmTokenCacheForTests,
} from './firebase-fcm-http-v1';

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function decodeBase64Url(value: string): string {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  return atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
}

export async function runFirebaseFcmHttpV1SyntheticTests(): Promise<Record<string, boolean>> {
  resetFirebaseFcmTokenCacheForTests();
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const pem = '-----BEGIN PRIVATE KEY-----' + String.fromCharCode(10) + base64(der).match(/.{1,64}/g)!.join(String.fromCharCode(10)) + String.fromCharCode(10) + '-----END PRIVATE KEY-----';
  const serviceAccountJson = JSON.stringify({
    project_id: 'rentitease-synthetic',
    client_email: 'worker-fixture@example.invalid',
    private_key: pem,
  });
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    calls.push({ url, init });
    if (url === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'synthetic-access-token', expires_in: 3600 }), { status: 200 });
    }
    return new Response(JSON.stringify({ name: 'projects/rentitease-synthetic/messages/synthetic-message-id' }), { status: 200 });
  };
  const sender = createFirebaseFcmHttpV1Sender({ serviceAccountJson, fetcher, now: () => 1_800_000_000_000 });
  const messageId = await sender.sendToDevice('synthetic-fcm-token', 'Visit approved', 'Your visit is approved', { type: 'VISIT_APPROVED', notificationId: 'notification-1' });
  await sender.sendToDevice('synthetic-fcm-token-2', 'Visit approved', 'Your visit is approved');
  const oauthCall = calls.find(call => call.url === 'https://oauth2.googleapis.com/token');
  const fcmCalls = calls.filter(call => call.url.includes('/messages:send'));
  const assertion = new URLSearchParams(String(oauthCall?.init?.body ?? '')).get('assertion') ?? '';
  const claims = assertion.split('.')[1] ? JSON.parse(decodeBase64Url(assertion.split('.')[1])) as Record<string, unknown> : {};
  const firstMessage = JSON.parse(String(fcmCalls[0]?.init?.body ?? '')) as { message?: { token?: string; notification?: { title?: string; body?: string }; data?: Record<string, string> } };
  const checks: Record<string, boolean> = {
    oauthJwtUsesServiceAccountIdentity: claims.iss === 'worker-fixture@example.invalid' &&
      claims.aud === 'https://oauth2.googleapis.com/token' &&
      claims.scope === 'https://www.googleapis.com/auth/firebase.messaging',
    jwtHasOneHourLifetime: typeof claims.iat === 'number' && claims.exp === (claims.iat as number) + 3600,
    fcmV1EndpointUsesProject: fcmCalls.length === 2 && fcmCalls[0].url === 'https://fcm.googleapis.com/v1/projects/rentitease-synthetic/messages:send',
    fcmPayloadContainsNotificationAndData: firstMessage.message?.token === 'synthetic-fcm-token' &&
      firstMessage.message.notification?.title === 'Visit approved' &&
      firstMessage.message.data?.notificationId === 'notification-1',
    oauthAccessTokenCachedWithinExpiry: calls.filter(call => call.url === 'https://oauth2.googleapis.com/token').length === 1,
    providerMessageIdReturned: messageId.endsWith('/synthetic-message-id'),
  };

  resetFirebaseFcmTokenCacheForTests();
  const invalidSender = createFirebaseFcmHttpV1Sender({
    serviceAccountJson,
    fetcher: async (input) => String(input) === 'https://oauth2.googleapis.com/token'
      ? new Response(JSON.stringify({ access_token: 'synthetic-access-token', expires_in: 3600 }), { status: 200 })
      : new Response(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'Requested entity was not found.', details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 }),
    now: () => 1_800_000_000_000,
  });
  let invalidTokenCode = '';
  try { await invalidSender.sendToDevice('expired-token', 'Title', 'Body'); }
  catch (error) { invalidTokenCode = String((error as { code?: unknown }).code ?? ''); }
  checks.unregisteredTokenHasCanonicalCode = invalidTokenCode === 'messaging/registration-token-not-registered';

  let malformedConfigRejected = false;
  try { createFirebaseFcmHttpV1Sender({ serviceAccountJson: '{}' }); }
  catch { malformedConfigRejected = true; }
  checks.malformedServiceAccountRejected = malformedConfigRejected;
  resetFirebaseFcmTokenCacheForTests();
  if (Object.values(checks).some(value => value !== true)) {
    throw new Error('Firebase FCM HTTP v1 synthetic checks failed: ' + Object.entries(checks).filter(([, value]) => !value).map(([key]) => key).join(', '));
  }
  return checks;
}
