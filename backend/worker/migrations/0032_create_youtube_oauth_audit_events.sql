-- Non-secret lifecycle audit. Never store access/refresh tokens, envelopes, keys, or provider bodies.
CREATE TABLE "YouTubeOAuthAuditEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  "credentialId" TEXT,
  "eventType" TEXT NOT NULL CHECK ("eventType" IN (
    'CONNECTED', 'REFRESHED', 'REFRESH_CONFLICT', 'ROTATED',
    'DISCONNECT_REMOTE_CONFIRMED', 'DISCONNECT_REMOTE_REJECTED',
    'DISCONNECT_REMOTE_UNAVAILABLE', 'LOCAL_REVOKED', 'REFRESH_UNAVAILABLE', 'ROTATION_CONFLICT', 'LOCAL_REVOKE_CONFLICT', 'REFRESH_ORPHANED_LOCK_REVOKED'
  )),
  "outcome" TEXT NOT NULL CHECK ("outcome" IN ('SUCCESS', 'CONFLICT', 'REJECTED', 'UNAVAILABLE')),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("credentialId") REFERENCES "YouTubeOAuthCredential" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "YouTubeOAuthAuditEvent_ownerId_createdAt_idx"
  ON "YouTubeOAuthAuditEvent"("ownerId", "createdAt");
CREATE INDEX "YouTubeOAuthAuditEvent_credentialId_createdAt_idx"
  ON "YouTubeOAuthAuditEvent"("credentialId", "createdAt");
