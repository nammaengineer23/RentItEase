-- Isolated D1 atomicity probe. No application tables or data.
CREATE TABLE "WorkerAtomicProbe" (
    "id" INTEGER NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL CHECK ("status" IN ('pending', 'processed'))
);

CREATE TABLE "WorkerAtomicProbeEvents" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "probe_id" INTEGER NOT NULL REFERENCES "WorkerAtomicProbe"("id"),
    "event_key" TEXT NOT NULL UNIQUE
);

INSERT INTO "WorkerAtomicProbe" ("id", "status")
VALUES (1, 'pending'), (2, 'pending');
INSERT INTO "WorkerAtomicProbeEvents" ("probe_id", "event_key")
VALUES (1, 'already-used');
