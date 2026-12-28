-- D1-compatible durable notification outbox and per-device delivery ledger.
-- Mirrors backend/prisma/schema.prisma without PostgreSQL-only JSONB/TIMESTAMP types.
CREATE TABLE "NotificationOutbox" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "notificationId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "data" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING'
    CHECK ("status" IN ('PENDING', 'PROCESSING', 'RETRY', 'COMPLETED', 'PARTIAL_FAILURE', 'SKIPPED', 'FAILED')),
  "attemptCount" INTEGER NOT NULL DEFAULT 0 CHECK ("attemptCount" >= 0),
  "maxAttempts" INTEGER NOT NULL DEFAULT 8 CHECK ("maxAttempts" > 0),
  "availableAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" DATETIME,
  "lockToken" TEXT,
  "lastError" TEXT,
  "completedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "NotificationOutbox_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "NotificationOutbox_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NotificationOutbox_notificationId_key" ON "NotificationOutbox"("notificationId");
CREATE UNIQUE INDEX "NotificationOutbox_idempotencyKey_key" ON "NotificationOutbox"("idempotencyKey");
CREATE INDEX "NotificationOutbox_status_availableAt_createdAt_idx" ON "NotificationOutbox"("status", "availableAt", "createdAt");
CREATE INDEX "NotificationOutbox_lockedAt_idx" ON "NotificationOutbox"("lockedAt");
CREATE INDEX "NotificationOutbox_userId_createdAt_idx" ON "NotificationOutbox"("userId", "createdAt");

CREATE TABLE "NotificationOutboxDelivery" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eventId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING'
    CHECK ("status" IN ('PENDING', 'RETRY', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED')),
  "attemptCount" INTEGER NOT NULL DEFAULT 0 CHECK ("attemptCount" >= 0),
  "nextAttemptAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT,
  "sentAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "NotificationOutboxDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "NotificationOutbox" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "NotificationOutboxDelivery_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "UserDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "NotificationOutboxDelivery_eventId_deviceId_key" UNIQUE ("eventId", "deviceId")
);
CREATE INDEX "NotificationOutboxDelivery_eventId_status_nextAttemptAt_idx" ON "NotificationOutboxDelivery"("eventId", "status", "nextAttemptAt");
