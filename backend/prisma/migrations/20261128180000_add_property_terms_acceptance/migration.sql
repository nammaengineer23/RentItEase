CREATE TABLE "PropertyTermsAcceptance" (
  "id" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "termsVersion" TEXT NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PropertyTermsAcceptance_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PropertyTermsAcceptance_propertyId_acceptedAt_idx"
  ON "PropertyTermsAcceptance"("propertyId", "acceptedAt");

CREATE INDEX "PropertyTermsAcceptance_ownerId_acceptedAt_idx"
  ON "PropertyTermsAcceptance"("ownerId", "acceptedAt");

ALTER TABLE "PropertyTermsAcceptance"
  ADD CONSTRAINT "PropertyTermsAcceptance_propertyId_fkey"
  FOREIGN KEY ("propertyId") REFERENCES "Property"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyTermsAcceptance"
  ADD CONSTRAINT "PropertyTermsAcceptance_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
