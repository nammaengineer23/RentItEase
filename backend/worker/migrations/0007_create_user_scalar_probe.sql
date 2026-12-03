-- Isolated scalar compatibility probe mirroring backend User columns.
-- Relations and all production/user data are intentionally excluded.
CREATE TABLE "UserScalarProbe" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "fullName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "firebaseUid" TEXT,
  "phone" TEXT,
  "role" TEXT NOT NULL DEFAULT 'USER' CHECK ("role" IN ('USER', 'OWNER', 'ADMIN')),
  "ownerRequestStatus" TEXT NOT NULL DEFAULT 'NONE' CHECK ("ownerRequestStatus" IN ('NONE', 'PENDING', 'APPROVED', 'REJECTED')),
  "ownerRequestedAt" DATETIME,
  "ownerReviewedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "deletedAt" DATETIME,
  "passwordHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "photoUrl" TEXT,
  CONSTRAINT "UserScalarProbe_email_key" UNIQUE ("email"),
  CONSTRAINT "UserScalarProbe_firebaseUid_key" UNIQUE ("firebaseUid"),
  CONSTRAINT "UserScalarProbe_phone_key" UNIQUE ("phone")
);
CREATE INDEX "UserScalarProbe_ownerRequestStatus_idx" ON "UserScalarProbe"("ownerRequestStatus");
