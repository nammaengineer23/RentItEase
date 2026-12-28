-- Serialize uploads for a given multipart part number so a concurrent retry cannot overwrite its R2 ETag.
CREATE TABLE "PropertyMediaMultipartPartClaim" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "sessionId" TEXT NOT NULL,
  "partNumber" INTEGER NOT NULL CHECK ("partNumber" BETWEEN 1 AND 10000),
  "claimOwner" TEXT NOT NULL,
  "leaseExpiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PropertyMediaMultipartPartClaim_session_part_key" UNIQUE ("sessionId","partNumber"),
  CONSTRAINT "PropertyMediaMultipartPartClaim_session_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "PropertyMediaMultipartSession"("id") ON DELETE CASCADE
);
CREATE INDEX "PropertyMediaMultipartPartClaim_lease_idx"
  ON "PropertyMediaMultipartPartClaim"("leaseExpiresAt");
