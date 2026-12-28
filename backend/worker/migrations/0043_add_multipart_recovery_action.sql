-- Persist which R2 multipart operation must be retried after a transient failure.
-- Existing FAILED rows remain non-retryable until reconciled; their prior action is unknowable.
ALTER TABLE "PropertyMediaMultipartSession"
  ADD COLUMN "recoveryAction" TEXT
  CHECK ("recoveryAction" IS NULL OR "recoveryAction" IN ('COMPLETE', 'ABORT'));
