import type { EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';

type D1Result = { success: boolean; meta?: { changes?: number } };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
  run(): Promise<D1Result>;
};
export type YoutubeOAuthCredentialD1Database = {
  prepare(sql: string): D1Statement;
  /** D1 batch executes all statements transactionally: either credential and audit both persist, or neither does. */
  batch(statements: D1Statement[]): Promise<D1Result[]>;
};

export type YoutubeOAuthCredentialSafeMetadata = {
  id: string;
  youtubeChannelId: string;
  channelTitle: string | null;
  connectedAt: string;
  lastRefreshedAt: string | null;
  updatedAt: string;
};

export type StoredYoutubeOAuthCredential = {
  id: string;
  ownerId: string;
  youtubeChannelId: string;
  channelTitle: string | null;
  envelopeVersion: 1;
  keyVersion: string;
  iv: string;
  ciphertext: string;
  status: 'ACTIVE';
  connectedAt: string;
  lastRefreshedAt: string | null;
  revokedAt: null;
  updatedAt: string;
};

function validId(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\r\n]/.test(value);
}
function validEnvelope(envelope: EncryptedYoutubeRefreshToken): boolean {
  return envelope?.envelopeVersion === 1 &&
    /^[A-Za-z0-9._-]{1,64}$/.test(envelope.keyVersion) &&
    typeof envelope.iv === 'string' && envelope.iv.length > 0 && envelope.iv.length <= 64 &&
    typeof envelope.ciphertext === 'string' && envelope.ciphertext.length >= 24 && envelope.ciphertext.length <= 32768;
}
function oneChange(result: D1Result): boolean {
  return result.success === true && result.meta?.changes === 1;
}

/** Internal-only repository. Callers must authenticate the owner before invoking it. */
export function createYoutubeOAuthCredentialD1Repository(db: YoutubeOAuthCredentialD1Database) {
  return {
    async insertActive(input: {
      id: string; ownerId: string; youtubeChannelId: string; channelTitle?: string | null;
      envelope: EncryptedYoutubeRefreshToken; now: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.youtubeChannelId) ||
          !validEnvelope(input.envelope) || !Number.isFinite(Date.parse(input.now))) return false;
      const result = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
        ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
        VALUES (?,?,?,?,?,?,?,?, 'ACTIVE', ?, NULL, ?, ?)`)
        .bind(input.id, input.ownerId, input.youtubeChannelId, input.channelTitle ?? null,
          input.envelope.envelopeVersion, input.envelope.keyVersion, input.envelope.iv, input.envelope.ciphertext,
          input.now, input.now, input.now).run();
      return oneChange(result);
    },

    /**
     * Persists a new credential and its CONNECTED audit event in one D1 transaction.
     * A partial success is impossible: callback success always has its audit record.
     */
    async insertActiveWithAudit(input: {
      id: string; ownerId: string; youtubeChannelId: string; channelTitle?: string | null;
      envelope: EncryptedYoutubeRefreshToken; now: string; auditEventId: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.youtubeChannelId) ||
          !validId(input.auditEventId) || !validEnvelope(input.envelope) ||
          !Number.isFinite(Date.parse(input.now))) return false;
      const credential = db.prepare(`INSERT INTO "YouTubeOAuthCredential"
        ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
        VALUES (?,?,?,?,?,?,?,?, 'ACTIVE', ?, NULL, ?, ?)`)
        .bind(input.id, input.ownerId, input.youtubeChannelId, input.channelTitle ?? null,
          input.envelope.envelopeVersion, input.envelope.keyVersion, input.envelope.iv, input.envelope.ciphertext,
          input.now, input.now, input.now);
      const audit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt")
        VALUES (?,?,?,'CONNECTED','SUCCESS',?)`)
        .bind(input.auditEventId, input.ownerId, input.id, input.now);
      const results = await db.batch([credential, audit]);
      return results.length === 2 && results.every(oneChange);
    },

    /** Lists owner-scoped connection metadata without selecting encrypted token columns. */
    async listActiveMetadataForOwner(input: { ownerId: string; limit?: number }): Promise<YoutubeOAuthCredentialSafeMetadata[]> {
      if (!validId(input.ownerId)) return [];
      const limit = Number.isInteger(input.limit) ? Math.min(20, Math.max(1, input.limit!)) : 10;
      const result = await db.prepare(`SELECT "id","youtubeChannelId","channelTitle","connectedAt","lastRefreshedAt","updatedAt"
        FROM "YouTubeOAuthCredential" WHERE "ownerId"=? AND "status"='ACTIVE'
          AND "iv" IS NOT NULL AND "ciphertext" IS NOT NULL AND "revokedAt" IS NULL
        ORDER BY "updatedAt" DESC LIMIT ?`)
        .bind(input.ownerId, limit).all<YoutubeOAuthCredentialSafeMetadata>();
      return result.success === true && Array.isArray(result.results) ? result.results : [];
    },

    async isRevokedForOwner(input: { id: string; ownerId: string }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId)) return false;
      const row = await db.prepare(`SELECT "id" FROM "YouTubeOAuthCredential"
        WHERE "id"=? AND "ownerId"=? AND "status"='REVOKED' AND "revokedAt" IS NOT NULL
          AND "iv" IS NULL AND "ciphertext" IS NULL`)
        .bind(input.id, input.ownerId).first<{ id: string }>();
      return row?.id === input.id;
    },

    async findActiveForOwner(input: { id: string; ownerId: string }): Promise<StoredYoutubeOAuthCredential | null> {
      if (!validId(input.id) || !validId(input.ownerId)) return null;
      return db.prepare(`SELECT "id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","lastRefreshedAt","revokedAt","updatedAt"
        FROM "YouTubeOAuthCredential" WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "iv" IS NOT NULL AND "ciphertext" IS NOT NULL AND "revokedAt" IS NULL`)
        .bind(input.id, input.ownerId).first<StoredYoutubeOAuthCredential>();
    },

    /** CAS on current envelope ensures concurrent rotations cannot silently overwrite each other. */
    async replaceEnvelope(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; nextEnvelope: EncryptedYoutubeRefreshToken; now: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !input.expectedKeyVersion ||
          !input.expectedIv || !input.expectedCiphertext || !validEnvelope(input.nextEnvelope) || !Number.isFinite(Date.parse(input.now))) return false;
      const result = await db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "envelopeVersion"=?, "keyVersion"=?, "iv"=?, "ciphertext"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL
          AND "keyVersion"=? AND "iv"=? AND "ciphertext"=?`)
        .bind(input.nextEnvelope.envelopeVersion, input.nextEnvelope.keyVersion, input.nextEnvelope.iv,
          input.nextEnvelope.ciphertext, input.now, input.id, input.ownerId,
          input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext).run();
      return oneChange(result);
    },

    /** Re-encrypts a credential under the active key and records ROTATED atomically. */
    async replaceEnvelopeWithRotationAudit(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; nextEnvelope: EncryptedYoutubeRefreshToken;
      now: string; auditEventId: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.auditEventId) ||
          !input.expectedKeyVersion || !input.expectedIv || !input.expectedCiphertext ||
          !validEnvelope(input.nextEnvelope) || !Number.isFinite(Date.parse(input.now))) return false;
      const update = db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "envelopeVersion"=?, "keyVersion"=?, "iv"=?, "ciphertext"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL
          AND "keyVersion"=? AND "iv"=? AND "ciphertext"=?`)
        .bind(input.nextEnvelope.envelopeVersion, input.nextEnvelope.keyVersion, input.nextEnvelope.iv,
          input.nextEnvelope.ciphertext, input.now, input.id, input.ownerId,
          input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext);
      const audit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt")
        SELECT ?,?,?,'ROTATED','SUCCESS',? WHERE changes()=1`)
        .bind(input.auditEventId, input.ownerId, input.id, input.now);
      const results = await db.batch([update, audit]);
      return results.length === 2 && results.every(oneChange);
    },

    /** Updates refresh timestamp and records success in one D1 transaction. */
    async markRefreshedWithAudit(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; now: string; auditEventId: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.auditEventId) ||
          !input.expectedKeyVersion || !input.expectedIv || !input.expectedCiphertext ||
          !Number.isFinite(Date.parse(input.now))) return false;
      const update = db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "lastRefreshedAt"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "keyVersion"=?
          AND "iv"=? AND "ciphertext"=? AND "revokedAt" IS NULL`)
        .bind(input.now, input.now, input.id, input.ownerId, input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext);
      const audit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt")
        SELECT ?,?,?,'REFRESHED','SUCCESS',? WHERE changes()=1`)
        .bind(input.auditEventId, input.ownerId, input.id, input.now);
      const results = await db.batch([update, audit]);
      return results.length === 2 && results.every(oneChange);
    },

    /** Persists a provider-rotated refresh token and success audit atomically. */
    async replaceEnvelopeWithAudit(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; nextEnvelope: EncryptedYoutubeRefreshToken;
      now: string; auditEventId: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.auditEventId) ||
          !input.expectedKeyVersion || !input.expectedIv || !input.expectedCiphertext ||
          !validEnvelope(input.nextEnvelope) || !Number.isFinite(Date.parse(input.now))) return false;
      const update = db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "envelopeVersion"=?, "keyVersion"=?, "iv"=?, "ciphertext"=?, "lastRefreshedAt"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL
          AND "keyVersion"=? AND "iv"=? AND "ciphertext"=?`)
        .bind(input.nextEnvelope.envelopeVersion, input.nextEnvelope.keyVersion, input.nextEnvelope.iv,
          input.nextEnvelope.ciphertext, input.now, input.now, input.id, input.ownerId,
          input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext);
      const audit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt")
        SELECT ?,?,?,'REFRESHED','SUCCESS',? WHERE changes()=1`)
        .bind(input.auditEventId, input.ownerId, input.id, input.now);
      const results = await db.batch([update, audit]);
      return results.length === 2 && results.every(oneChange);
    },

    /** Confirms an ambiguous D1 write using both the exact envelope and its audit ID. */
    async confirmEnvelopeWithAudit(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; auditEventId: string; eventType: 'REFRESHED';
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.auditEventId)) return false;
      const credential = await db.prepare(`SELECT "keyVersion","iv","ciphertext" FROM "YouTubeOAuthCredential"
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL`)
        .bind(input.id, input.ownerId)
        .first<{ keyVersion: string; iv: string | null; ciphertext: string | null }>();
      if (credential?.keyVersion !== input.expectedKeyVersion || credential.iv !== input.expectedIv ||
          credential.ciphertext !== input.expectedCiphertext) return false;
      const audit = await db.prepare(`SELECT "id" FROM "YouTubeOAuthAuditEvent"
        WHERE "id"=? AND "ownerId"=? AND "credentialId"=? AND "eventType"=? AND "outcome"='SUCCESS'`)
        .bind(input.auditEventId, input.ownerId, input.id, input.eventType)
        .first<{ id: string }>();
      return audit?.id === input.auditEventId;
    },

    /** Revocation is an atomic tombstone: ciphertext and IV are cleared in the same CAS update. */
    async revoke(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; now: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !input.expectedKeyVersion ||
          !input.expectedIv || !input.expectedCiphertext || !Number.isFinite(Date.parse(input.now))) return false;
      const result = await db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "status"='REVOKED', "iv"=NULL, "ciphertext"=NULL, "revokedAt"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL
          AND "keyVersion"=? AND "iv"=? AND "ciphertext"=?`)
        .bind(input.now, input.now, input.id, input.ownerId,
          input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext).run();
      return oneChange(result);
    },

    /**
     * Tombstones the local credential and records both remote and local
     * disconnect outcomes in one D1 transaction.
     */
    async revokeWithAudit(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; now: string;
      remoteAudit: { id: string; eventType: 'DISCONNECT_REMOTE_CONFIRMED' | 'DISCONNECT_REMOTE_REJECTED' | 'DISCONNECT_REMOTE_UNAVAILABLE'; outcome: 'SUCCESS' | 'REJECTED' | 'UNAVAILABLE' };
      localAuditId: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.remoteAudit.id) ||
          !validId(input.localAuditId) || !input.expectedKeyVersion || !input.expectedIv ||
          !input.expectedCiphertext || !Number.isFinite(Date.parse(input.now))) return false;
      const revoke = db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "status"='REVOKED', "iv"=NULL, "ciphertext"=NULL, "revokedAt"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL
          AND "keyVersion"=? AND "iv"=? AND "ciphertext"=?`)
        .bind(input.now, input.now, input.id, input.ownerId,
          input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext);
      const remoteAudit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt") SELECT ?,?,?,?,?,? WHERE changes()=1`)
        .bind(input.remoteAudit.id, input.ownerId, input.id, input.remoteAudit.eventType, input.remoteAudit.outcome, input.now);
      const localAudit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt") SELECT ?,?,?,'LOCAL_REVOKED','SUCCESS',? WHERE changes()=1`)
        .bind(input.localAuditId, input.ownerId, input.id, input.now);
      const results = await db.batch([revoke, remoteAudit, localAudit]);
      return results.length === 3 && results.every(oneChange);
    },

    /** Revokes an orphaned refresh credential and records the precise recovery reason atomically. */
    async revokeOrphanedRefreshWithAudit(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; now: string; auditEventId: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !validId(input.auditEventId) ||
          !input.expectedKeyVersion || !input.expectedIv || !input.expectedCiphertext ||
          !Number.isFinite(Date.parse(input.now))) return false;
      const revoke = db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "status"='REVOKED', "iv"=NULL, "ciphertext"=NULL, "revokedAt"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "revokedAt" IS NULL
          AND "keyVersion"=? AND "iv"=? AND "ciphertext"=?`)
        .bind(input.now, input.now, input.id, input.ownerId,
          input.expectedKeyVersion, input.expectedIv, input.expectedCiphertext);
      const audit = db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt")
        SELECT ?,?,?,'REFRESH_ORPHANED_LOCK_REVOKED','SUCCESS',? WHERE changes()=1`)
        .bind(input.auditEventId, input.ownerId, input.id, input.now);
      const results = await db.batch([revoke, audit]);
      return results.length === 2 && results.every(oneChange);
    },

    async markRefreshed(input: {
      id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
      expectedCiphertext: string; now: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) || !input.expectedKeyVersion ||
          !input.expectedIv || !input.expectedCiphertext || !Number.isFinite(Date.parse(input.now))) return false;
      const result = await db.prepare(`UPDATE "YouTubeOAuthCredential"
        SET "lastRefreshedAt"=?, "updatedAt"=?
        WHERE "id"=? AND "ownerId"=? AND "status"='ACTIVE' AND "keyVersion"=?
          AND "iv"=? AND "ciphertext"=? AND "revokedAt" IS NULL`)
        .bind(input.now, input.now, input.id, input.ownerId, input.expectedKeyVersion,
          input.expectedIv, input.expectedCiphertext).run();
      return oneChange(result);
    },
  };
}
