-- Canonical Property + PropertyAmenity schema foundation.
-- Money is stored as integer paise (signed 64-bit SQLite INTEGER / Prisma BigInt).
-- Coordinates are signed integer microdegrees; area fields retain SQLite REAL.
CREATE TABLE "Property" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "pricePaise" BIGINT NOT NULL CHECK ("pricePaise" BETWEEN -99999999999 AND 99999999999),
  "transactionType" TEXT NOT NULL DEFAULT 'RENT' CHECK ("transactionType" IN ('RENT','LEASE','SALE','SITE_RENT','SITE_LEASE','SITE_SALE')),
  "askingPricePaise" BIGINT CHECK ("askingPricePaise" IS NULL OR "askingPricePaise" BETWEEN -999999999999 AND 999999999999),
  "priceNegotiable" BOOLEAN NOT NULL DEFAULT 0,
  "leaseTermMonths" INTEGER,
  "leaseRenewalTerms" TEXT,
  "landArea" REAL CHECK ("landArea" IS NULL OR (typeof("landArea") IN ('integer', 'real') AND abs("landArea") <= 1.7976931348623157e308)),
  "landAreaUnit" TEXT,
  "siteFrontage" REAL CHECK ("siteFrontage" IS NULL OR (typeof("siteFrontage") IN ('integer', 'real') AND abs("siteFrontage") <= 1.7976931348623157e308)),
  "siteFacing" TEXT,
  "roadAccess" BOOLEAN,
  "zoning" TEXT,
  "layoutApprovalDetails" TEXT,
  "surveyReference" TEXT,
  "documentReviewStatus" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED' CHECK ("documentReviewStatus" IN ('NOT_SUBMITTED','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED')),
  "dailyRentEnabled" BOOLEAN NOT NULL DEFAULT 0,
  "dailyRentPaise" BIGINT CHECK ("dailyRentPaise" IS NULL OR "dailyRentPaise" BETWEEN -99999999999 AND 99999999999),
  "address" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "country" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "bedrooms" INTEGER NOT NULL,
  "bathrooms" INTEGER NOT NULL,
  "balconies" INTEGER NOT NULL DEFAULT 0,
  "floor" INTEGER NOT NULL DEFAULT 0,
  "totalFloors" INTEGER NOT NULL DEFAULT 0,
  "area" REAL NOT NULL CHECK (typeof("area") IN ('integer', 'real') AND abs("area") <= 1.7976931348623157e308),
  "propertyType" TEXT NOT NULL CHECK ("propertyType" IN ('APARTMENT','HOUSE','LAND','VILLA','STUDIO','ROOM','PG')),
  "furnishing" TEXT NOT NULL CHECK ("furnishing" IN ('UNFURNISHED','SEMI_FURNISHED','FULLY_FURNISHED')),
  "parking" BOOLEAN NOT NULL DEFAULT 0,
  "petFriendly" BOOLEAN NOT NULL DEFAULT 0,
  "securityDepositPaise" BIGINT NOT NULL CHECK ("securityDepositPaise" BETWEEN -99999999999 AND 99999999999),
  "isAvailable" BOOLEAN NOT NULL DEFAULT 1,
  "isVerified" BOOLEAN NOT NULL DEFAULT 0,
  "lifecycleStatus" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("lifecycleStatus" IN ('DRAFT','SUBMITTED','VERIFIED','PUBLISHED','BOOKED','OCCUPIED','UNAVAILABLE','ARCHIVED')),
  "ownerId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "landmark" TEXT,
  "latitudeMicrodegrees" INTEGER CHECK ("latitudeMicrodegrees" IS NULL OR "latitudeMicrodegrees" BETWEEN -90000000 AND 90000000),
  "locality" TEXT,
  "longitudeMicrodegrees" INTEGER CHECK ("longitudeMicrodegrees" IS NULL OR "longitudeMicrodegrees" BETWEEN -180000000 AND 180000000),
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "videoUrl" TEXT,
  "videoPublicId" TEXT,
  CONSTRAINT "Property_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Property_dailyRentEnabled_idx" ON "Property"("dailyRentEnabled");
CREATE INDEX "Property_transactionType_isAvailable_createdAt_idx" ON "Property"("transactionType", "isAvailable", "createdAt");
CREATE INDEX "Property_transactionType_city_isAvailable_idx" ON "Property"("transactionType", "city", "isAvailable");
CREATE INDEX "Property_isVerified_isAvailable_createdAt_idx" ON "Property"("isVerified", "isAvailable", "createdAt");
CREATE INDEX "Property_isVerified_isAvailable_city_createdAt_idx" ON "Property"("isVerified", "isAvailable", "city", "createdAt");
CREATE INDEX "Property_ownerId_createdAt_idx" ON "Property"("ownerId", "createdAt");
CREATE INDEX "Property_latitudeMicrodegrees_longitudeMicrodegrees_isVerified_isAvailable_idx" ON "Property"("latitudeMicrodegrees", "longitudeMicrodegrees", "isVerified", "isAvailable");

CREATE TABLE "PropertyAmenity" (
  "propertyId" TEXT NOT NULL,
  "amenityId" TEXT NOT NULL,
  CONSTRAINT "PropertyAmenity_propertyId_amenityId_pk" PRIMARY KEY ("propertyId", "amenityId"),
  CONSTRAINT "PropertyAmenity_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyAmenity_amenityId_fkey" FOREIGN KEY ("amenityId") REFERENCES "Amenity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
