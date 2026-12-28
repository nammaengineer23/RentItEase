export type YoutubeOAuthAuthorizationSessionDatabase = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
    };
  };
};

export type EncryptedYoutubeOAuthPkceVerifier = {
  envelopeVersion: 1;
  keyVersion: string;
  iv: string;
  ciphertext: string;
};

export type ConsumedYoutubeOAuthAuthorizationSession = {
  id: string;
  ownerId: string;
  envelopeVersion: 1;
  keyVersion: string;
  iv: string;
  ciphertext: string;
  expiresAt: string;
  consumedAt: string;
};

const MAX_SESSION_TTL_MS = 10 * 60 * 1000;

function validText(value: string, max = 256): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !/[\r\n]/.test(value);
}
function validStateHash(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}
function validVerifierEnvelope(value: EncryptedYoutubeOAuthPkceVerifier): boolean {
  return value?.envelopeVersion === 1 &&
    /^[A-Za-z0-9._-]{1,64}$/.test(value.keyVersion) &&
    typeof value.iv === 'string' && value.iv.length >= 16 && value.iv.length <= 64 &&
    typeof value.ciphertext === 'string' && value.ciphertext.length >= 24 && value.ciphertext.length <= 32768;
}

/** D1 persistence boundary: callers hash state and encrypt the verifier before invoking this repository. */
export function createYoutubeOAuthAuthorizationSessionD1Repository(db: YoutubeOAuthAuthorizationSessionDatabase) {
  return {
    async create(input: {
      id: string; ownerId: string; stateHash: string;
      verifierEnvelope: EncryptedYoutubeOAuthPkceVerifier;
      createdAt: string; expiresAt: string;
    }): Promise<boolean> {
      const created = Date.parse(input.createdAt);
      const expires = Date.parse(input.expiresAt);
      if (!validText(input.id) || !validText(input.ownerId) || !validStateHash(input.stateHash) ||
          !validVerifierEnvelope(input.verifierEnvelope) || !Number.isFinite(created) ||
          !Number.isFinite(expires) || expires <= created || expires - created > MAX_SESSION_TTL_MS) return false;
      const result = await db.prepare(`INSERT INTO "YouTubeOAuthAuthorizationSession"
        ("id","ownerId","stateHash","envelopeVersion","keyVersion","iv","ciphertext","expiresAt","createdAt")
        VALUES (?,?,?,?,?,?,?,?,?)`)
        .bind(input.id, input.ownerId, input.stateHash, input.verifierEnvelope.envelopeVersion,
          input.verifierEnvelope.keyVersion, input.verifierEnvelope.iv, input.verifierEnvelope.ciphertext,
          input.expiresAt, input.createdAt).run();
      return result.success === true && result.meta?.changes === 1;
    },

    /** Atomic UPDATE ... RETURNING guarantees that only one callback can consume a valid session. */
    async consume(input: { stateHash: string; ownerId: string; now: string }): Promise<ConsumedYoutubeOAuthAuthorizationSession | null> {
      if (!validStateHash(input.stateHash) || !validText(input.ownerId) || !Number.isFinite(Date.parse(input.now))) return null;
      return db.prepare(`UPDATE "YouTubeOAuthAuthorizationSession"
        SET "consumedAt"=?
        WHERE "stateHash"=? AND "ownerId"=? AND "consumedAt" IS NULL AND "expiresAt">?
        RETURNING "id","ownerId","envelopeVersion","keyVersion","iv","ciphertext","expiresAt","consumedAt"`)
        .bind(input.now, input.stateHash, input.ownerId, input.now)
        .first<ConsumedYoutubeOAuthAuthorizationSession>();
    },

    /** Public OAuth callback consumes an unguessable state once and recovers its bound owner. */
    async consumeForCallback(input: { stateHash: string; now: string }): Promise<ConsumedYoutubeOAuthAuthorizationSession | null> {
      if (!validStateHash(input.stateHash) || !Number.isFinite(Date.parse(input.now))) return null;
      return db.prepare(`UPDATE "YouTubeOAuthAuthorizationSession"
        SET "consumedAt"=?
        WHERE "stateHash"=? AND "consumedAt" IS NULL AND "expiresAt">?
        RETURNING "id","ownerId","envelopeVersion","keyVersion","iv","ciphertext","expiresAt","consumedAt"`)
        .bind(input.now, input.stateHash, input.now)
        .first<ConsumedYoutubeOAuthAuthorizationSession>();
    },

    /** Removes only expired rows; active unexpired sessions are never swept. */
    async deleteExpired(input: { now: string }): Promise<number> {
      if (!Number.isFinite(Date.parse(input.now))) return 0;
      const result = await db.prepare(`DELETE FROM "YouTubeOAuthAuthorizationSession"
        WHERE "expiresAt"<=? AND "consumedAt" IS NULL`).bind(input.now).run();
      return result.success === true ? Math.max(0, result.meta?.changes ?? 0) : 0;
    },
  };
}
