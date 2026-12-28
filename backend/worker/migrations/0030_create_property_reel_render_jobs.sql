-- Durable, consent-bound queue for trusted Remotion rendering.
-- This records work only; no renderer is invoked and no social publishing is enabled.
CREATE TABLE "PropertyReelRenderJob" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "sourceVideoAssetId" TEXT NOT NULL,
  "consentVersion" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'PENDING'
    CHECK ("status" IN ('PENDING','PROCESSING','RETRY','COMPLETED','FAILED','CANCELLED')),
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
  "maxAttempts" INTEGER NOT NULL DEFAULT 3 CHECK ("maxAttempts" BETWEEN 1 AND 3),
  "availableAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseToken" TEXT,
  "leaseExpiresAt" DATETIME,
  "rendererJobId" TEXT,
  "outputGeneratedReelId" TEXT,
  "lastErrorCode" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "PropertyReelRenderJob_propertyId_fkey"
    FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyReelRenderJob_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyReelRenderJob_sourceVideoAssetId_fkey"
    FOREIGN KEY ("sourceVideoAssetId") REFERENCES "PropertyOriginalVideoAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyReelRenderJob_outputGeneratedReelId_fkey"
    FOREIGN KEY ("outputGeneratedReelId") REFERENCES "PropertyGeneratedReel" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "PropertyReelRenderJob_status_availableAt_idx"
  ON "PropertyReelRenderJob"("status","availableAt");
CREATE INDEX "PropertyReelRenderJob_propertyId_createdAt_idx"
  ON "PropertyReelRenderJob"("propertyId","createdAt");
CREATE INDEX "PropertyReelRenderJob_ownerId_createdAt_idx"
  ON "PropertyReelRenderJob"("ownerId","createdAt");
CREATE INDEX "PropertyReelRenderJob_leaseExpiresAt_idx"
  ON "PropertyReelRenderJob"("leaseExpiresAt");
