-- Persist verified original owner-uploaded videos as a distinct private asset.
-- Generated reels and YouTube publication records remain separate concerns.
CREATE TABLE "PropertyOriginalVideoAsset" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "uploadIntentId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "contentType" TEXT NOT NULL CHECK ("contentType" IN ('video/mp4', 'video/quicktime', 'video/x-m4v')),
  "byteSize" BIGINT NOT NULL CHECK ("byteSize" > 0 AND "byteSize" <= 524288000),
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK ("status" IN ('AVAILABLE', 'DELETE_PENDING', 'DELETED')),
  "youtubePublicationId" TEXT,
  "youtubeUrl" TEXT,
  "youtubePublishedAt" DATETIME,
  "originalDeletedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PropertyOriginalVideoAsset_uploadIntentId_key" UNIQUE ("uploadIntentId"),
  CONSTRAINT "PropertyOriginalVideoAsset_objectKey_key" UNIQUE ("objectKey"),
  CONSTRAINT "PropertyOriginalVideoAsset_propertyId_fkey"
    FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyOriginalVideoAsset_uploadIntentId_fkey"
    FOREIGN KEY ("uploadIntentId") REFERENCES "PropertyMediaUploadIntent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyOriginalVideoAsset_propertyId_createdAt_idx"
  ON "PropertyOriginalVideoAsset"("propertyId", "createdAt");
CREATE INDEX "PropertyOriginalVideoAsset_ownerId_status_idx"
  ON "PropertyOriginalVideoAsset"("ownerId", "status");
CREATE INDEX "PropertyOriginalVideoAsset_youtubePublicationId_idx"
  ON "PropertyOriginalVideoAsset"("youtubePublicationId");
