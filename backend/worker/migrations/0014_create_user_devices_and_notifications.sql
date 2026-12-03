-- User device registrations and in-app notifications.
CREATE TABLE "UserDevice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "platform" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "UserDevice_token_key" UNIQUE ("token"),
  CONSTRAINT "UserDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "UserDevice_userId_idx" ON "UserDevice"("userId");
CREATE TABLE "Notification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "isRead" BOOLEAN NOT NULL DEFAULT 0 CHECK ("isRead" IN (0, 1)),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "type" TEXT NOT NULL DEFAULT 'GENERAL' CHECK ("type" IN (
    'VISIT_REQUEST', 'VISIT_APPROVED', 'VISIT_REJECTED', 'VISIT_COMPLETED',
    'REVIEW_ADDED', 'FAVORITE_ADDED', 'PROPERTY_APPROVED', 'PROPERTY_REJECTED',
    'GENERAL', 'CHAT_MESSAGE', 'VISIT_CANCELLED'
  )),
  "relatedId" TEXT,
  CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Notification_userId_idx" ON "Notification"("userId");
CREATE INDEX "Notification_relatedId_idx" ON "Notification"("relatedId");
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
