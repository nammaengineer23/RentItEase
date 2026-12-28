-- Durable, idempotent YouTube publishing attempts for registered generated reels.
CREATE TABLE "YoutubePublicationAttempt" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "assetId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CLAIMED'
    CHECK ("status" IN ('CLAIMED', 'UPLOADING', 'RECONCILIATION_REQUIRED', 'PUBLISHED', 'FAILED_PRE_UPLOAD')),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "completedAt" DATETIME,
  "providerVideoId" TEXT,
  CONSTRAINT "YoutubePublicationAttempt_assetId_fkey"
    FOREIGN KEY ("assetId") REFERENCES "PropertyGeneratedReel" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "YoutubePublicationAttempt_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "YoutubePublicationAttempt_assetId_unique" UNIQUE ("assetId")
);
CREATE INDEX "YoutubePublicationAttempt_ownerId_status_idx"
  ON "YoutubePublicationAttempt"("ownerId", "status");
