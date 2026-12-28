-- Add a fixture password hash to test one-time reset consumption.
ALTER TABLE "TokenUserProbe"
ADD COLUMN "passwordHash" TEXT NOT NULL DEFAULT 'initial-fixture-hash';
