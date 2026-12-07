-- Prevent two pending/approved visit requests from claiming the same property/time.
-- Rejected, cancelled, and completed visits do not reserve a slot.
CREATE UNIQUE INDEX IF NOT EXISTS PropertyVisit_active_slot_unique
ON PropertyVisit(propertyId, visitDate)
WHERE status IN ('PENDING', 'APPROVED');
