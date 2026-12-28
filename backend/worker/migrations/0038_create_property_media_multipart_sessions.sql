-- Durable metadata for Worker-mediated R2 multipart uploads.
-- No FK is intentional: abort/recovery records must survive property/intent cascades.
CREATE TABLE "PropertyMediaMultipartSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "uploadIntentId" TEXT NOT NULL UNIQUE,
  "r2UploadId" TEXT NOT NULL UNIQUE,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "mediaKind" TEXT NOT NULL CHECK ("mediaKind" IN ('IMAGE', 'ORIGINAL_VIDEO', 'GENERATED_REEL')),
  "objectKey" TEXT NOT NULL UNIQUE,
  "contentType" TEXT NOT NULL,
  "partSize" INTEGER NOT NULL CHECK ("partSize" >= 5242880),
  "maxBytes" INTEGER NOT NULL CHECK ("maxBytes" > 0 AND "maxBytes" <= 524288000),
  "expectedPartCount" INTEGER NOT NULL CHECK ("expectedPartCount" > 0 AND "expectedPartCount" <= 10000),
  "status" TEXT NOT NULL DEFAULT 'UPLOADING'
    CHECK ("status" IN ('UPLOADING', 'COMPLETING', 'COMPLETED', 'ABORTING', 'ABORTED', 'EXPIRED', 'FAILED')),
  "expiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "completedAt" DATETIME,
  "abortedAt" DATETIME,
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
  "nextAttemptAt" DATETIME,
  "leaseOwner" TEXT,
  "leaseExpiresAt" DATETIME,
  "lastErrorCode" TEXT,
  CHECK (
    ("leaseOwner" IS NULL AND "leaseExpiresAt" IS NULL)
    OR
    ("leaseOwner" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL)
  )
);
CREATE INDEX "PropertyMediaMultipartSession_status_expiresAt_idx"
  ON "PropertyMediaMultipartSession"("status", "expiresAt");
CREATE INDEX "PropertyMediaMultipartSession_status_nextAttemptAt_idx"
  ON "PropertyMediaMultipartSession"("status", "nextAttemptAt");
CREATE INDEX "PropertyMediaMultipartSession_ownerId_status_idx"
  ON "PropertyMediaMultipartSession"("ownerId", "status");
