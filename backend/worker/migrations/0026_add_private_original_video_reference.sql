-- Keep the original uploaded property video separate from generated social reels.
ALTER TABLE "Property" ADD COLUMN "originalVideoObjectKey" TEXT;
CREATE UNIQUE INDEX "Property_originalVideoObjectKey_key"
  ON "Property"("originalVideoObjectKey");
