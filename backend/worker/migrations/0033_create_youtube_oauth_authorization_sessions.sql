-- One-time YouTube OAuth authorization state. Never persist raw state or plaintext PKCE verifier.
CREATE TABLE "YouTubeOAuthAuthorizationSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  "stateHash" TEXT NOT NULL UNIQUE,
  "envelopeVersion" INTEGER NOT NULL DEFAULT 1 CHECK ("envelopeVersion" = 1),
  "keyVersion" TEXT NOT NULL,
  "iv" TEXT NOT NULL,
  "ciphertext" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "consumedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK (length("stateHash") = 43),
  CHECK (length("iv") BETWEEN 16 AND 64),
  CHECK (length("ciphertext") BETWEEN 24 AND 32768)
);
CREATE INDEX "YouTubeOAuthAuthorizationSession_ownerId_expiresAt_idx"
  ON "YouTubeOAuthAuthorizationSession"("ownerId", "expiresAt");
CREATE INDEX "YouTubeOAuthAuthorizationSession_expiresAt_idx"
  ON "YouTubeOAuthAuthorizationSession"("expiresAt");
