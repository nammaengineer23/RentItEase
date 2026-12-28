-- Establish the canonical User scalar foundation without repurposing the
-- minimal User table used by the historical OtpCode compatibility probe.
-- The old fixture is retained under explicit probe-only names.
ALTER TABLE "OtpCode" RENAME TO "OtpCodeProbe";
ALTER TABLE "User" RENAME TO "OtpCodeUserProbe";

CREATE TABLE "User" (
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
  "isActive" BOOLEAN NOT NULL DEFAULT 1 CHECK ("isActive" IN (0, 1)),
  "photoUrl" TEXT,
  CONSTRAINT "User_email_key" UNIQUE ("email"),
  CONSTRAINT "User_firebaseUid_key" UNIQUE ("firebaseUid"),
  CONSTRAINT "User_phone_key" UNIQUE ("phone")
);

CREATE INDEX "User_ownerRequestStatus_idx" ON "User"("ownerRequestStatus");
