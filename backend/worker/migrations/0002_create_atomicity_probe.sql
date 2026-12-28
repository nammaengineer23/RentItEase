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
VALUES
    (1, 'pending'),
    (2, 'pending'),
    (3, 'pending'),
    (4, 'pending'),
    (5, 'pending'),
    (6, 'pending'),
    (7, 'pending'),
    (8, 'pending'),
    (9, 'pending'),
    (10, 'pending'),
    (11, 'pending'),
    (12, 'pending'),
    (13, 'pending'),
    (14, 'pending'),
    (15, 'pending'),
    (16, 'pending'),
    (17, 'pending'),
    (18, 'pending'),
    (19, 'pending'),
    (20, 'pending'),
    (21, 'pending'),
    (22, 'pending');
INSERT INTO "WorkerAtomicProbeEvents" ("probe_id", "event_key")
VALUES (1, 'already-used');
