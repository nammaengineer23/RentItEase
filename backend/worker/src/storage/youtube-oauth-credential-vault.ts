const ENVELOPE_VERSION = 1;
const MAX_TOKEN_LENGTH = 16_384;

export type EncryptedYoutubeRefreshToken = {
  envelopeVersion: 1;
  keyVersion: string;
  iv: string;
  ciphertext: string;
};

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  if (!value || value.length > 32_768 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('Invalid encrypted YouTube credential envelope.');
  }
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function validateContext(accountId: string, keyVersion: string, token?: string): void {
  if (!accountId || accountId.length > 256 || /[\\r\\n]/.test(accountId) ||
      !keyVersion || keyVersion.length > 64 || !/^[A-Za-z0-9._-]+$/.test(keyVersion)) {
    throw new Error('A valid YouTube account and encryption key version are required.');
  }
  if (token !== undefined && (!token || token.length > MAX_TOKEN_LENGTH || /[\\r\\n]/.test(token))) {
    throw new Error('A valid YouTube refresh token is required.');
  }
}

async function importAesKey(rawKey: Uint8Array): Promise<CryptoKey> {
  if (!(rawKey instanceof Uint8Array) || rawKey.byteLength !== 32) {
    throw new Error('YouTube credential encryption key must be exactly 32 bytes.');
  }
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function additionalData(accountId: string, keyVersion: string): Uint8Array {
  return new TextEncoder().encode(`rentitease:youtube-oauth:v${ENVELOPE_VERSION}:${keyVersion}:${accountId}`);
}

/** Encrypts one account's refresh token; raw key material must come from a Worker secret. */
export async function encryptYoutubeRefreshToken(input: {
  accountId: string;
  keyVersion: string;
  rawKey: Uint8Array;
  refreshToken: string;
}): Promise<EncryptedYoutubeRefreshToken> {
  validateContext(input.accountId, input.keyVersion, input.refreshToken);
  const key = await importAesKey(input.rawKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(input.refreshToken);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(input.accountId, input.keyVersion), tagLength: 128 },
    key,
    plaintext,
  );
  return {
    envelopeVersion: 1,
    keyVersion: input.keyVersion,
    iv: encodeBase64(iv),
    ciphertext: encodeBase64(new Uint8Array(ciphertext)),
  };
}

/** Decrypts only when account ID and key version match the authenticated encryption context. */
export async function decryptYoutubeRefreshToken(input: {
  accountId: string;
  rawKey: Uint8Array;
  envelope: EncryptedYoutubeRefreshToken;
}): Promise<string> {
  const envelope = input.envelope;
  if (!envelope || envelope.envelopeVersion !== 1) {
    throw new Error('Unsupported encrypted YouTube credential envelope.');
  }
  validateContext(input.accountId, envelope.keyVersion);
  const iv = decodeBase64(envelope.iv);
  const ciphertext = decodeBase64(envelope.ciphertext);
  if (iv.byteLength !== 12 || ciphertext.byteLength < 17 || ciphertext.byteLength > MAX_TOKEN_LENGTH + 16) {
    throw new Error('Invalid encrypted YouTube credential envelope.');
  }
  const key = await importAesKey(input.rawKey);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: additionalData(input.accountId, envelope.keyVersion), tagLength: 128 },
      key,
      ciphertext,
    );
  } catch {
    throw new Error('YouTube credential authentication failed.');
  }
  const token = new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
  validateContext(input.accountId, envelope.keyVersion, token);
  return token;
}
