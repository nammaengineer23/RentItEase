-- Generated marketing reels are stored independently from original owner-uploaded videos.
-- Publication metadata is recorded only after YouTube processing/visibility confirmation.
CREATE TABLE "PropertyGeneratedReel" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL UNIQUE,
  "contentType" TEXT NOT NULL CHECK ("contentType" IN ('video/mp4', 'video/quicktime', 'video/x-m4v')),
  "byteSize" BIGINT NOT NULL CHECK ("byteSize" > 0 AND "byteSize" <= 524288000),
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK ("status" IN ('AVAILABLE', 'RETIRED')),
  "youtubePublicationId" TEXT,
  "youtubeUrl" TEXT,
  "youtubePublishedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "PropertyGeneratedReel_propertyId_fkey"
    FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyGeneratedReel_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyGeneratedReel_propertyId_createdAt_idx"
  ON "PropertyGeneratedReel"("propertyId", "createdAt");
CREATE INDEX "PropertyGeneratedReel_ownerId_status_idx"
  ON "PropertyGeneratedReel"("ownerId", "status");
CREATE INDEX "PropertyGeneratedReel_youtubePublicationId_idx"
  ON "PropertyGeneratedReel"("youtubePublicationId");
