-- Persist the server-observed successful R2 parts; never accept a client completion manifest as authority.
CREATE TABLE "PropertyMediaMultipartPart" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "sessionId" TEXT NOT NULL,
  "partNumber" INTEGER NOT NULL CHECK ("partNumber" BETWEEN 1 AND 10000),
  "etag" TEXT NOT NULL CHECK (length("etag") BETWEEN 1 AND 256),
  "byteSize" INTEGER NOT NULL CHECK ("byteSize" > 0 AND "byteSize" <= 5368709120),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PropertyMediaMultipartPart_sessionId_partNumber_key" UNIQUE ("sessionId", "partNumber"),
  CONSTRAINT "PropertyMediaMultipartPart_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "PropertyMediaMultipartSession"("id") ON DELETE CASCADE
);
CREATE INDEX "PropertyMediaMultipartPart_sessionId_partNumber_idx"
  ON "PropertyMediaMultipartPart"("sessionId", "partNumber");
