-- Isolated D1 compatibility probe mirroring AuthOtpChallenge.
-- No authentication behaviour or production OTP data is migrated.
CREATE TABLE "AuthOtpChallenge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "target" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "AuthOtpChallenge_target_purpose_idx" ON "AuthOtpChallenge"("target", "purpose");
CREATE INDEX "AuthOtpChallenge_expiresAt_idx" ON "AuthOtpChallenge"("expiresAt");
