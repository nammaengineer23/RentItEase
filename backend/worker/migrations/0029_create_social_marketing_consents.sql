-- Owner-controlled consent record; revocation remains explicit and auditable.
CREATE TABLE "SocialMarketingConsent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL UNIQUE,
  "ownerId" TEXT NOT NULL,
  "approved" BOOLEAN NOT NULL DEFAULT 0,
  "consentVersion" TEXT NOT NULL DEFAULT '1.0',
  "consentedAt" DATETIME,
  "revokedAt" DATETIME,
  "preparedVideoUrl" TEXT,
  "preparedCaption" TEXT,
  "preparedTitle" TEXT,
  "preparedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "SocialMarketingConsent_propertyId_fkey"
    FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SocialMarketingConsent_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SocialMarketingConsent_ownerId_idx"
  ON "SocialMarketingConsent"("ownerId");
CREATE INDEX "SocialMarketingConsent_approved_idx"
  ON "SocialMarketingConsent"("approved");
