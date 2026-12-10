-- Stores only encrypted YouTube refresh-token envelopes; no plaintext token or key material.
-- The Worker must resolve encryption keys from its secret manager using keyVersion.
CREATE TABLE "YouTubeOAuthCredential" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  "youtubeChannelId" TEXT NOT NULL UNIQUE,
  "channelTitle" TEXT,
  "envelopeVersion" INTEGER NOT NULL DEFAULT 1 CHECK ("envelopeVersion" = 1),
  "keyVersion" TEXT NOT NULL,
  "iv" TEXT,
  "ciphertext" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK ("status" IN ('ACTIVE', 'REVOKED')),
  "connectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastRefreshedAt" DATETIME,
  "revokedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "YouTubeOAuthCredential_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "YouTubeOAuthCredential_envelope_state_check"
    CHECK (
      ("status" = 'ACTIVE' AND "iv" IS NOT NULL AND "ciphertext" IS NOT NULL AND "revokedAt" IS NULL)
      OR
      ("status" = 'REVOKED' AND "iv" IS NULL AND "ciphertext" IS NULL AND "revokedAt" IS NOT NULL)
    )
);
CREATE INDEX "YouTubeOAuthCredential_ownerId_status_updatedAt_idx"
  ON "YouTubeOAuthCredential"("ownerId", "status", "updatedAt");
CREATE INDEX "YouTubeOAuthCredential_status_updatedAt_idx"
  ON "YouTubeOAuthCredential"("status", "updatedAt");
