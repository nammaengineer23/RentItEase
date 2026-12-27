-- Preserve pending private upload intents when a property is deleted.
-- A presigned PUT may remain usable until expiresAt, so cleanup is delayed until
-- ten minutes after expiry (or until the current time, whichever is later).
-- The durable job intentionally survives the cascading deletion of the intent.
CREATE TRIGGER "PropertyMediaUploadIntent_pending_delete_cleanup"
AFTER DELETE ON "PropertyMediaUploadIntent"
WHEN OLD."status" = 'PENDING' AND OLD."mediaKind" = 'IMAGE'
  AND NOT EXISTS (SELECT 1 FROM "PropertyImage" p WHERE p."objectKey" = OLD."objectKey")
  AND NOT EXISTS (SELECT 1 FROM "PropertyOriginalVideoAsset" v WHERE v."objectKey" = OLD."objectKey")
BEGIN
  INSERT OR IGNORE INTO "PropertyMediaOrphanCleanupJob"
    ("id","uploadIntentId","propertyId","ownerId","mediaKind","objectKey","status","availableAt","updatedAt")
  VALUES (
    lower(hex(randomblob(16))),
    OLD."id",
    OLD."propertyId",
    OLD."ownerId",
    OLD."mediaKind",
    OLD."objectKey",
    'PENDING',
    max(datetime(OLD."expiresAt", '+10 minutes'), CURRENT_TIMESTAMP),
    CURRENT_TIMESTAMP
  );
END;
