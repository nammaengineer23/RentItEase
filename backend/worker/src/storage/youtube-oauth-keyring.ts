import type { EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';

const KEY_BYTES = 32;
const MAX_KEYRING_LENGTH = 16_384;

function decodeKey(value: string): Uint8Array {
  if (typeof value !== 'string' || value.length > 128 ||
      !/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new Error('YouTube encryption keyring is invalid.');
  }
  let decoded: Uint8Array;
  try {
    const binary = atob(value);
    decoded = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    throw new Error('YouTube encryption keyring is invalid.');
  }
  if (decoded.byteLength !== KEY_BYTES) {
    decoded.fill(0);
    throw new Error('YouTube encryption keyring is invalid.');
  }
  return decoded;
}

function validVersion(value: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(value);
}

/**
 * Worker-secret keyring format: JSON object mapping immutable key versions to
 * base64-encoded 32-byte AES-256 keys. Never store this JSON in D1 or source.
 */
export function createYoutubeOAuthKeyring(secretJson: string, activeVersion: string) {
  if (typeof secretJson !== 'string' || secretJson.length === 0 ||
      secretJson.length > MAX_KEYRING_LENGTH || !validVersion(activeVersion)) {
    throw new Error('YouTube encryption keyring configuration is invalid.');
  }
  let parsed: unknown;
  try { parsed = JSON.parse(secretJson); }
  catch { throw new Error('YouTube encryption keyring configuration is invalid.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('YouTube encryption keyring configuration is invalid.');
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0 || entries.length > 16 ||
      entries.some(([version, key]) => !validVersion(version) || typeof key !== 'string')) {
    throw new Error('YouTube encryption keyring configuration is invalid.');
  }
  const keys = new Map<string, Uint8Array>();
  try {
    for (const [version, encoded] of entries) keys.set(version, decodeKey(encoded as string));
    if (!keys.has(activeVersion)) throw new Error('YouTube active encryption key version is unavailable.');
  } catch (error) {
    for (const key of keys.values()) key.fill(0);
    throw error instanceof Error && error.message === 'YouTube active encryption key version is unavailable.'
      ? error : new Error('YouTube encryption keyring configuration is invalid.');
  }

  return {
    activeVersion,
    versions: [...keys.keys()],
    resolve(version: string): Uint8Array {
      const key = keys.get(version);
      if (!key) throw new Error('YouTube encryption key version is unavailable.');
      return key.slice();
    },
    resolveEnvelope(envelope: Pick<EncryptedYoutubeRefreshToken, 'keyVersion' | 'envelopeVersion'>): Uint8Array {
      if (envelope.envelopeVersion !== 1) throw new Error('Unsupported YouTube credential envelope.');
      return this.resolve(envelope.keyVersion);
    },
    destroy(): void {
      for (const key of keys.values()) key.fill(0);
      keys.clear();
    },
  };
}
