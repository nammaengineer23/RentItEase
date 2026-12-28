-- Record the exact client-declared object length so the final part cannot be truncated.
ALTER TABLE "PropertyMediaMultipartSession"
  ADD COLUMN "expectedBytes" INTEGER NOT NULL DEFAULT 1
  CHECK ("expectedBytes" > 0 AND "expectedBytes" <= "maxBytes");

UPDATE "PropertyMediaMultipartSession" SET "expectedBytes"="maxBytes" WHERE "expectedBytes"=1;
