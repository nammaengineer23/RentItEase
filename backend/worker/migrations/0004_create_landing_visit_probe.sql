-- Isolated D1 compatibility probe mirroring the LandingVisit model.
-- Multiple NULL visitorId values are valid; non-NULL values are unique.
-- Contains no production data and does not modify PostgreSQL migrations.
CREATE TABLE "LandingVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "visitorId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "LandingVisit_visitorId_key" ON "LandingVisit"("visitorId");
CREATE INDEX "LandingVisit_createdAt_idx" ON "LandingVisit"("createdAt");
CREATE INDEX "LandingVisit_lastSeenAt_idx" ON "LandingVisit"("lastSeenAt");
