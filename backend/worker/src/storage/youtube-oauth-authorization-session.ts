import { createYoutubeOAuthAuthorizationRequest } from './youtube-oauth-authorization';
import type { ConsumedYoutubeOAuthAuthorizationSession, EncryptedYoutubeOAuthPkceVerifier } from './youtube-oauth-authorization-session.d1-repository';
import type { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';

type Keyring = ReturnType<typeof createYoutubeOAuthKeyring>;
type SessionRepository = {
  create(input: { id: string; ownerId: string; stateHash: string; verifierEnvelope: EncryptedYoutubeOAuthPkceVerifier; createdAt: string; expiresAt: string }): Promise<boolean>;
  consume(input: { stateHash: string; ownerId: string; now: string }): Promise<ConsumedYoutubeOAuthAuthorizationSession | null>;
  consumeForCallback(input: { stateHash: string; now: string }): Promise<ConsumedYoutubeOAuthAuthorizationSession | null>;
};

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) throw new Error('Invalid OAuth session value.');
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
function validOwner(ownerId: string): boolean {
  return typeof ownerId === 'string' && ownerId.length > 0 && ownerId.length <= 256 && !/[\r\n]/.test(ownerId);
}
function additionalData(sessionId: string, ownerId: string, keyVersion: string): Uint8Array {
  return new TextEncoder().encode(`rentitease:youtube-oauth-session:v1:${keyVersion}:${ownerId}:${sessionId}`);
}
async function hashState(state: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(state));
  return base64Url(new Uint8Array(digest));
}
async function encryptVerifier(input: { verifier: string; sessionId: string; ownerId: string; keyVersion: string; rawKey: Uint8Array }): Promise<EncryptedYoutubeOAuthPkceVerifier> {
  if (input.rawKey.byteLength !== 32 || input.verifier.length !== 43) throw new Error('OAuth verifier encryption configuration is invalid.');
  const key = await crypto.subtle.importKey('raw', input.rawKey, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: additionalData(input.sessionId, input.ownerId, input.keyVersion), tagLength: 128,
  }, key, new TextEncoder().encode(input.verifier));
  return { envelopeVersion: 1, keyVersion: input.keyVersion, iv: base64Url(iv), ciphertext: base64Url(new Uint8Array(ciphertext)) };
}
async function decryptVerifier(input: { envelope: ConsumedYoutubeOAuthAuthorizationSession; rawKey: Uint8Array }): Promise<string> {
  if (input.envelope.envelopeVersion !== 1 || input.rawKey.byteLength !== 32 ||
      !/^[A-Za-z0-9._-]{1,64}$/.test(input.envelope.keyVersion)) throw new Error('Unsupported OAuth verifier envelope.');
  const key = await crypto.subtle.importKey('raw', input.rawKey, { name: 'AES-GCM' }, false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: decodeBase64Url(input.envelope.iv),
    additionalData: additionalData(input.envelope.id, input.envelope.ownerId, input.envelope.keyVersion), tagLength: 128,
  }, key, decodeBase64Url(input.envelope.ciphertext));
  const verifier = new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
  if (verifier.length !== 43 || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) throw new Error('Stored OAuth verifier is invalid.');
  return verifier;
}

/** Creates an owner-bound OAuth request and persists its one-time state before returning the redirect URL. */
export async function startYoutubeOAuthAuthorization(input: {
  ownerId: string; clientId: string; redirectUri: string; keyring: Keyring;
  repository: SessionRepository; now?: string; createId?: () => string;
}): Promise<{ authorizationUrl: string; expiresAt: string }> {
  if (!validOwner(input.ownerId)) throw new Error('An authenticated YouTube OAuth owner is required.');
  const now = input.now ?? new Date().toISOString();
  const createdMs = Date.parse(now);
  if (!Number.isFinite(createdMs)) throw new Error('A valid OAuth session timestamp is required.');
  const expiresAt = new Date(createdMs + 10 * 60 * 1000).toISOString();
  const sessionId = input.createId?.() ?? crypto.randomUUID();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) throw new Error('A secure OAuth session ID is required.');
  const request = await createYoutubeOAuthAuthorizationRequest({ clientId: input.clientId, redirectUri: input.redirectUri });
  let key: Uint8Array | undefined;
  try {
    key = input.keyring.resolve(input.keyring.activeVersion);
    const [stateHash, verifierEnvelope] = await Promise.all([
      hashState(request.state),
      encryptVerifier({ verifier: request.codeVerifier, sessionId, ownerId: input.ownerId,
        keyVersion: input.keyring.activeVersion, rawKey: key }),
    ]);
    const saved = await input.repository.create({
      id: sessionId, ownerId: input.ownerId, stateHash, verifierEnvelope,
      createdAt: new Date(createdMs).toISOString(), expiresAt,
    });
    if (!saved) throw new Error('YouTube OAuth authorization session could not be saved.');
    return { authorizationUrl: request.authorizationUrl, expiresAt };
  } finally {
    key?.fill(0);
  }
}

/** Consumes state once for the authenticated owner, then decrypts the PKCE verifier in memory. */
export async function consumeYoutubeOAuthAuthorization(input: {
  ownerId: string; state: string; keyring: Keyring; repository: SessionRepository; now?: string;
}): Promise<{ codeVerifier: string } | null> {
  if (!validOwner(input.ownerId) || typeof input.state !== 'string' ||
      input.state.length !== 43 || !/^[A-Za-z0-9_-]{43}$/.test(input.state)) return null;
  const now = input.now ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(now))) return null;
  const stateHash = await hashState(input.state);
  const session = await input.repository.consume({ stateHash, ownerId: input.ownerId, now });
  if (!session) return null;
  let key: Uint8Array | undefined;
  try {
    key = input.keyring.resolve(session.keyVersion);
    return { codeVerifier: await decryptVerifier({ envelope: session, rawKey: key }) };
  } finally {
    key?.fill(0);
  }
}

/** Public Google redirect callback: state is a short-lived, one-time capability.
 * The owner is recovered from the stored session, never accepted from the browser.
 */
export async function consumeYoutubeOAuthCallbackState(input: {
  state: string; keyring: Keyring; repository: SessionRepository; now?: string;
}): Promise<{ ownerId: string; codeVerifier: string } | null> {
  if (typeof input.state !== 'string' || input.state.length !== 43 ||
      !/^[A-Za-z0-9_-]{43}$/.test(input.state)) return null;
  const now = input.now ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(now))) return null;
  const stateHash = await hashState(input.state);
  const session = await input.repository.consumeForCallback({ stateHash, now });
  if (!session) return null;
  let key: Uint8Array | undefined;
  try {
    key = input.keyring.resolve(session.keyVersion);
    return { ownerId: session.ownerId, codeVerifier: await decryptVerifier({ envelope: session, rawKey: key }) };
  } finally {
    key?.fill(0);
  }
}
