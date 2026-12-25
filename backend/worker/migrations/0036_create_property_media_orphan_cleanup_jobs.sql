-- Durable, restart-safe cleanup queue for expired private property-media uploads.
-- Jobs intentionally have no FK to Property or PropertyMediaUploadIntent: deleting a
-- property must not erase the only record needed to remove its private R2 object.
CREATE TABLE "PropertyMediaOrphanCleanupJob" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "uploadIntentId" TEXT NOT NULL UNIQUE,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "mediaKind" TEXT NOT NULL CHECK ("mediaKind" IN ('IMAGE', 'ORIGINAL_VIDEO')),
  "objectKey" TEXT NOT NULL UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'PENDING'
    CHECK ("status" IN ('PENDING', 'CLAIMED', 'RETRY', 'COMPLETED')),
  "availableAt" DATETIME NOT NULL,
  "leaseOwner" TEXT,
  "leaseExpiresAt" DATETIME,
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
  "lastErrorCode" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "completedAt" DATETIME,
  CHECK (
    ("status" = 'CLAIMED' AND "leaseOwner" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL)
    OR
    ("status" <> 'CLAIMED' AND "leaseOwner" IS NULL AND "leaseExpiresAt" IS NULL)
  )
);
CREATE INDEX "PropertyMediaOrphanCleanupJob_status_availableAt_idx"
  ON "PropertyMediaOrphanCleanupJob"("status", "availableAt");
CREATE INDEX "PropertyMediaOrphanCleanupJob_status_leaseExpiresAt_idx"
  ON "PropertyMediaOrphanCleanupJob"("status", "leaseExpiresAt");
