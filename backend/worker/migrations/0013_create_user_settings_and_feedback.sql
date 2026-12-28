-- First canonical User child tables; both depend only on User.
CREATE TABLE "UserSettings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "pushNotifications" BOOLEAN NOT NULL DEFAULT 1 CHECK ("pushNotifications" IN (0, 1)),
  "emailNotifications" BOOLEAN NOT NULL DEFAULT 1 CHECK ("emailNotifications" IN (0, 1)),
  "smsNotifications" BOOLEAN NOT NULL DEFAULT 0 CHECK ("smsNotifications" IN (0, 1)),
  "darkMode" BOOLEAN NOT NULL DEFAULT 0 CHECK ("darkMode" IN (0, 1)),
  "language" TEXT NOT NULL DEFAULT 'en',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "UserSettings_userId_key" UNIQUE ("userId"),
  CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "AppFeedback" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT,
  "platform" TEXT,
  "appVersion" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AppFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AppFeedback_userId_idx" ON "AppFeedback"("userId");
CREATE INDEX "AppFeedback_rating_idx" ON "AppFeedback"("rating");
CREATE INDEX "AppFeedback_createdAt_idx" ON "AppFeedback"("createdAt");
