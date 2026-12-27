-- A part number may have only one active uploader; reserve it before sending bytes to R2.
ALTER TABLE "PropertyMediaMultipartPart"
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'UPLOADED'
  CHECK ("status" IN ('UPLOADING','UPLOADED'));
ALTER TABLE "PropertyMediaMultipartPart"
  ADD COLUMN "leaseOwner" TEXT;
ALTER TABLE "PropertyMediaMultipartPart"
  ADD COLUMN "leaseExpiresAt" DATETIME;
CREATE INDEX "PropertyMediaMultipartPart_status_lease_idx"
  ON "PropertyMediaMultipartPart"("status","leaseExpiresAt");
