-- Add a truthful audit event for owner-authorized recovery of a refresh lock
-- whose Durable Object journal is confirmed absent. Existing migrations stay immutable.
CREATE TABLE IF NOT EXISTS "_YouTubeOAuthRecoveryAuditEventMigration" ("id" INTEGER PRIMARY KEY);
DROP TABLE "_YouTubeOAuthRecoveryAuditEventMigration";

-- SQLite CHECK constraints cannot be altered in place. Rebuild the audit table while
-- preserving its rows, indexes, foreign keys, and original event vocabulary.
CREATE TABLE "YouTubeOAuthAuditEvent_new" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  "credentialId" TEXT,
  "eventType" TEXT NOT NULL CHECK ("eventType" IN (
    'CONNECTED', 'REFRESHED', 'REFRESH_CONFLICT', 'ROTATED',
    'DISCONNECT_REMOTE_CONFIRMED', 'DISCONNECT_REMOTE_REJECTED',
    'DISCONNECT_REMOTE_UNAVAILABLE', 'LOCAL_REVOKED', 'REFRESH_UNAVAILABLE',
    'ROTATION_CONFLICT', 'LOCAL_REVOKE_CONFLICT', 'REFRESH_ORPHANED_LOCK_REVOKED'
  )),
  "outcome" TEXT NOT NULL CHECK ("outcome" IN ('SUCCESS', 'CONFLICT', 'REJECTED', 'UNAVAILABLE')),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("credentialId") REFERENCES "YouTubeOAuthCredential" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "YouTubeOAuthAuditEvent_new" ("id","ownerId","credentialId","eventType","outcome","createdAt")
SELECT "id","ownerId","credentialId","eventType","outcome","createdAt" FROM "YouTubeOAuthAuditEvent";
DROP TABLE "YouTubeOAuthAuditEvent";
ALTER TABLE "YouTubeOAuthAuditEvent_new" RENAME TO "YouTubeOAuthAuditEvent";
CREATE INDEX "YouTubeOAuthAuditEvent_ownerId_createdAt_idx"
  ON "YouTubeOAuthAuditEvent"("ownerId", "createdAt");
CREATE INDEX "YouTubeOAuthAuditEvent_credentialId_createdAt_idx"
  ON "YouTubeOAuthAuditEvent"("credentialId", "createdAt");
