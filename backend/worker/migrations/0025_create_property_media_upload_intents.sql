-- Short-lived server-owned upload intents for private property media in R2.
-- Object keys are never returned as standalone API fields.
CREATE TABLE "PropertyMediaUploadIntent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "mediaKind" TEXT NOT NULL CHECK ("mediaKind" IN ('IMAGE', 'ORIGINAL_VIDEO')),
  "contentType" TEXT NOT NULL CHECK ("contentType" IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/x-m4v')),
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'COMPLETED', 'EXPIRED', 'REJECTED')),
  "expiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" DATETIME,
  "byteSize" BIGINT,
  CONSTRAINT "PropertyMediaUploadIntent_objectKey_key" UNIQUE ("objectKey"),
  CONSTRAINT "PropertyMediaUploadIntent_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyMediaUploadIntent_propertyId_status_createdAt_idx"
  ON "PropertyMediaUploadIntent"("propertyId", "status", "createdAt");
CREATE INDEX "PropertyMediaUploadIntent_ownerId_status_expiresAt_idx"
  ON "PropertyMediaUploadIntent"("ownerId", "status", "expiresAt");
CREATE INDEX "PropertyMediaUploadIntent_status_expiresAt_idx"
  ON "PropertyMediaUploadIntent"("status", "expiresAt");
