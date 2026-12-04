import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

const workerRoot = path.resolve(import.meta.dirname, "..");
const database = "rentitease-worker-prototype-local";
const userId = `parity-user-${randomUUID()}`;
const propertyId = `parity-property-${randomUUID()}`;
const objectKey = `properties/parity/${randomUUID()}.webp`;

function execute(sql) {
  return execFileSync("npx", [
    "wrangler", "d1", "execute", database, "--local", "--command", sql
  ], { cwd: workerRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 4 * 1024 * 1024 });
}
function expectConstraintFailure(label, sql) {
  let failed = false;
  try {
    execute(sql);
  } catch (error) {
    failed = true;
    const output = `${error.stdout ?? ""}\n${error.stderr ?? ""}\n${error.message ?? ""}`;
    assert.match(output, /constraint|check|unique|foreign key|SQLITE_CONSTRAINT|D1_ERROR/i, `${label} failed for an unexpected reason: ${output}`);
  }
  assert.ok(failed, `${label}: invalid row was unexpectedly accepted`);
}
function propertyInsert(id, overrides = {}) {
  const values = {
    id, title: "D1 parity fixture", description: "Synthetic validation only",
    pricePaise: 150000, transactionType: "RENT", address: "Test Road",
    city: "Bengaluru", state: "Karnataka", country: "India", pincode: "560001",
    bedrooms: 1, bathrooms: 1, area: 50, propertyType: "HOUSE",
    furnishing: "UNFURNISHED", securityDepositPaise: 0,
    ownerId: userId, updatedAt: "2026-12-04T00:00:00.000Z",
    ...overrides
  };
  const columns = Object.keys(values);
  const sqlValue = (value) => typeof value === "number" ? String(value) : `'${String(value).replace(/'/g, "''")}'`;
  return `INSERT INTO "Property" (${columns.map((name) => `"${name}"`).join(", ")}) VALUES (${columns.map((name) => sqlValue(values[name])).join(", ")})`;
}

execute(`INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES ('${userId}','Parity Fixture','${userId}@example.invalid','2026-12-04T00:00:00.000Z','synthetic-only')`);
try {
  execute(propertyInsert(propertyId));
  expectConstraintFailure("invalid Property transactionType", propertyInsert(`${propertyId}-bad-type`, { transactionType: "NOT_A_TRANSACTION" }));
  expectConstraintFailure("Property pricePaise upper bound", propertyInsert(`${propertyId}-bad-price`, { pricePaise: 10000000000 }));
  expectConstraintFailure("Property latitudeMicrodegrees upper bound", propertyInsert(`${propertyId}-bad-latitude`, { latitudeMicrodegrees: 90000001 }));
  expectConstraintFailure("Property owner foreign key", propertyInsert(`${propertyId}-bad-owner`, { ownerId: "missing-user-fixture" }));

  execute(`INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES ('${propertyId}-image','${objectKey}','${propertyId}')`);
  expectConstraintFailure(
    "PropertyImage section enum",
    `INSERT INTO "PropertyImage" ("id","objectKey","propertyId","section") VALUES ('${propertyId}-bad-section','properties/parity/bad-section.webp','${propertyId}','NOT_A_SECTION')`
  );
  expectConstraintFailure(
    "PropertyImage unique objectKey",
    `INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES ('${propertyId}-duplicate-image','${objectKey}','${propertyId}')`
  );
  console.log(JSON.stringify({
    status: "ok",
    database: "isolated local Wrangler D1 only",
    syntheticRowsOnly: true,
    rejected: [
      "invalid Property transactionType",
      "Property pricePaise upper bound",
      "Property latitudeMicrodegrees upper bound",
      "Property owner foreign key",
      "PropertyImage section enum",
      "PropertyImage unique objectKey"
    ]
  }, null, 2));
} finally {
  execute(`DELETE FROM "Property" WHERE "id" = '${propertyId}'`);
  execute(`DELETE FROM "User" WHERE "id" = '${userId}'`);
}
