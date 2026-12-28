-- Production-shaped auth fixtures for D1 port validation only.
-- Mirrors relevant User, RefreshToken, and PasswordResetToken fields.
CREATE TABLE "AuthPortUserProbe" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "fullName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "firebaseUid" TEXT,
  "phone" TEXT,
  "role" TEXT NOT NULL DEFAULT 'USER'
    CHECK ("role" IN ('USER', 'OWNER', 'ADMIN')),
  "ownerRequestStatus" TEXT NOT NULL DEFAULT 'NONE'
    CHECK ("ownerRequestStatus" IN ('NONE', 'PENDING', 'APPROVED', 'REJECTED')),
  "ownerRequestedAt" DATETIME,
  "ownerReviewedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "deletedAt" DATETIME,
  "passwordHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT 1,
  "photoUrl" TEXT,
  CONSTRAINT "AuthPortUserProbe_email_key" UNIQUE ("email"),
  CONSTRAINT "AuthPortUserProbe_firebaseUid_key" UNIQUE ("firebaseUid"),
  CONSTRAINT "AuthPortUserProbe_phone_key" UNIQUE ("phone")
);
CREATE INDEX "AuthPortUserProbe_ownerRequestStatus_idx"
  ON "AuthPortUserProbe"("ownerRequestStatus");

CREATE TABLE "AuthPortRefreshTokenProbe" (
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
  CONSTRAINT "AuthPortRefreshTokenProbe_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "AuthPortUserProbe" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AuthPortRefreshTokenProbe_userId_idx"
  ON "AuthPortRefreshTokenProbe"("userId");

CREATE TABLE "AuthPortPasswordResetTokenProbe" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "token" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuthPortPasswordResetTokenProbe_token_key" UNIQUE ("token"),
  CONSTRAINT "AuthPortPasswordResetTokenProbe_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "AuthPortUserProbe" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AuthPortPasswordResetTokenProbe_userId_idx"
  ON "AuthPortPasswordResetTokenProbe"("userId");
