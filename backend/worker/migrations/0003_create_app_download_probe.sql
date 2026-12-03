-- Isolated D1 compatibility probe mirroring the AppDownload model.
-- Contains no production data and does not modify the PostgreSQL migration history.
CREATE TABLE "AppDownload" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "AppDownload_createdAt_idx" ON "AppDownload"("createdAt");
