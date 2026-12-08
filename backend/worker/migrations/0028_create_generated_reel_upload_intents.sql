-- Upload intents are separate from original owner uploads and become reel records only after R2 verification.
CREATE TABLE "PropertyGeneratedReelUploadIntent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL UNIQUE,
  "contentType" TEXT NOT NULL CHECK ("contentType" IN ('video/mp4','video/quicktime','video/x-m4v')),
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','COMPLETED','EXPIRED','REJECTED')),
  "expiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" DATETIME,
  "byteSize" BIGINT CHECK ("byteSize" IS NULL OR ("byteSize" > 0 AND "byteSize" <= 524288000)),
  CONSTRAINT "PropertyGeneratedReelUploadIntent_propertyId_fkey"
    FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyGeneratedReelUploadIntent_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyGeneratedReelUploadIntent_propertyId_status_idx"
  ON "PropertyGeneratedReelUploadIntent"("propertyId","status");
CREATE INDEX "PropertyGeneratedReelUploadIntent_ownerId_createdAt_idx"
  ON "PropertyGeneratedReelUploadIntent"("ownerId","createdAt");
CREATE INDEX "PropertyGeneratedReelUploadIntent_expiresAt_idx"
  ON "PropertyGeneratedReelUploadIntent"("expiresAt");
