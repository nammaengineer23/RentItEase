-- Each successful property submission/resubmission records a new acceptance row.
-- No update path is provided; prior versions and timestamps remain queryable.
CREATE TABLE "PropertyTermsAcceptance" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "termsVersion" TEXT NOT NULL,
  "acceptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PropertyTermsAcceptance_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyTermsAcceptance_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyTermsAcceptance_propertyId_acceptedAt_idx" ON "PropertyTermsAcceptance"("propertyId", "acceptedAt");
CREATE INDEX "PropertyTermsAcceptance_ownerId_acceptedAt_idx" ON "PropertyTermsAcceptance"("ownerId", "acceptedAt");
