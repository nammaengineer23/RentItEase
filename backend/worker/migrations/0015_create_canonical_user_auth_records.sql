-- Canonical authentication records related to the complete D1 User.
-- Existing *Probe tables remain isolated and unchanged.
CREATE TABLE "RefreshToken" (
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
  CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

CREATE TABLE "PasswordResetToken" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "token" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PasswordResetToken_token_key" UNIQUE ("token"),
  CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

CREATE TABLE "OtpCode" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "otpHash" TEXT NOT NULL,
  "purpose" TEXT NOT NULL CHECK ("purpose" IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET')),
  "expiresAt" DATETIME NOT NULL,
  "isUsed" BOOLEAN NOT NULL DEFAULT 0 CHECK ("isUsed" IN (0, 1)),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OtpCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "OtpCodeCanonical_userId_idx" ON "OtpCode"("userId");
CREATE INDEX "OtpCodeCanonical_email_idx" ON "OtpCode"("email");
