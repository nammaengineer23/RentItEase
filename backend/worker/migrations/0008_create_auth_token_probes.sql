-- Isolated fixtures for auth token model field/constraint compatibility.
CREATE TABLE "TokenUserProbe" (
  "id" TEXT NOT NULL PRIMARY KEY
);
CREATE TABLE "RefreshTokenProbe" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "expiresAt" DATETIME NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "hashedToken" TEXT NOT NULL,
  "browser" TEXT,
  "deviceId" TEXT,
  "deviceName" TEXT,
  "ipAddress" TEXT,
  "lastUsedAt" DATETIME,
  "platform" TEXT,
  CONSTRAINT "RefreshTokenProbe_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "TokenUserProbe" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RefreshTokenProbe_userId_idx" ON "RefreshTokenProbe"("userId");
CREATE TABLE "PasswordResetTokenProbe" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "token" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PasswordResetTokenProbe_token_key" UNIQUE ("token"),
  CONSTRAINT "PasswordResetTokenProbe_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "TokenUserProbe" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PasswordResetTokenProbe_userId_idx" ON "PasswordResetTokenProbe"("userId");
