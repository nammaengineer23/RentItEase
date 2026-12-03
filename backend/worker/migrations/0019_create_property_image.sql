-- Property photos are private R2 objects. Persist object identity, not a URL.
CREATE TABLE "PropertyImage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "objectKey" TEXT NOT NULL,
  "isPrimary" BOOLEAN NOT NULL DEFAULT 0,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "propertyId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "section" TEXT NOT NULL DEFAULT 'OTHER' CHECK ("section" IN ('HALL','KITCHEN','BEDROOM','BATHROOM','BALCONY','DINING','LIVING_ROOM','EXTERIOR','PARKING','OTHER')),
  CONSTRAINT "PropertyImage_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyImage_objectKey_key" UNIQUE ("objectKey")
);
CREATE INDEX "PropertyImage_propertyId_displayOrder_idx" ON "PropertyImage"("propertyId", "displayOrder");
