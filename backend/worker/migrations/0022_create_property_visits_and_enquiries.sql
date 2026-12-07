-- Canonical PropertyVisit and PropertyEnquiry schema slices from backend/prisma/schema.prisma.
-- These tables are added only to the isolated Worker D1 prototype.
CREATE TABLE "PropertyVisit" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "visitDate" DATETIME NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING'
    CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED')),
  "notes" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "PropertyVisit_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyVisit_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyVisit_propertyId_idx" ON "PropertyVisit"("propertyId");
CREATE INDEX "PropertyVisit_tenantId_idx" ON "PropertyVisit"("tenantId");
CREATE INDEX "PropertyVisit_visitDate_idx" ON "PropertyVisit"("visitDate");
CREATE INDEX "PropertyVisit_tenantId_createdAt_idx" ON "PropertyVisit"("tenantId", "createdAt");
CREATE INDEX "PropertyVisit_propertyId_visitDate_status_idx" ON "PropertyVisit"("propertyId", "visitDate", "status");

CREATE TABLE "PropertyEnquiry" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN'
    CHECK ("status" IN ('OPEN', 'CONTACTED', 'CLOSED')),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "PropertyEnquiry_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PropertyEnquiry_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PropertyEnquiry_propertyId_status_createdAt_idx" ON "PropertyEnquiry"("propertyId", "status", "createdAt");
CREATE INDEX "PropertyEnquiry_senderId_createdAt_idx" ON "PropertyEnquiry"("senderId", "createdAt");
