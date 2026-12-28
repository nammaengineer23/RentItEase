-- Persistent, privacy-preserving fixed-window throttling for authentication endpoints.
-- The primary key is a SHA-256 digest; raw client IP addresses are never stored.
CREATE TABLE "AuthRateLimit" (
  "key" TEXT NOT NULL PRIMARY KEY,
  "windowStartedAt" INTEGER NOT NULL,
  "requestCount" INTEGER NOT NULL CHECK ("requestCount" >= 1),
  "updatedAt" INTEGER NOT NULL
);
CREATE INDEX "AuthRateLimit_updatedAt_idx" ON "AuthRateLimit"("updatedAt");
