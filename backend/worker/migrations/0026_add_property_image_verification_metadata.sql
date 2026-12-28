-- Persist the metadata verified against the private R2 object at finalization.
ALTER TABLE "PropertyImage" ADD COLUMN "contentType" TEXT;
ALTER TABLE "PropertyImage" ADD COLUMN "byteSize" BIGINT;
