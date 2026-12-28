-- Isolated OtpCode compatibility probe; User is a minimal test fixture only.
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY
);

CREATE TABLE "OtpCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL CHECK ("purpose" IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET')),
    "expiresAt" DATETIME NOT NULL,
    "isUsed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OtpCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OtpCode_userId_idx" ON "OtpCode"("userId");
CREATE INDEX "OtpCode_email_idx" ON "OtpCode"("email");
