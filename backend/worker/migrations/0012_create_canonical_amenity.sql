-- Canonical Amenity lookup table. PropertyAmenity join and Property FK are
-- deliberately deferred until the complete Property model is introduced.
CREATE TABLE "Amenity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Amenity_name_key" UNIQUE ("name")
);
