import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

const workerRoot = path.resolve(import.meta.dirname, "..");
const database = "rentitease-worker-prototype-local";
const userId = `parity-user-${randomUUID()}`;
const propertyId = `parity-property-${randomUUID()}`;
const objectKey = `properties/parity/${randomUUID()}.webp`;
const amenityId = `parity-amenity-${randomUUID()}`;

function execute(sql) {
  return execFileSync("npx", [
    "wrangler", "d1", "execute", database, "--local", "--command", sql
  ], { cwd: workerRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 4 * 1024 * 1024, timeout: 30_000 });
}
function queryJsonRows(sql, field) {
  const stdout = execFileSync("npx", [
    "wrangler", "d1", "execute", database, "--local", "--json", "--command", sql
  ], { cwd: workerRoot, encoding: "utf8", maxBuffer: 4 * 1024 * 1024, timeout: 30_000 });
  const parsed = JSON.parse(stdout);
  const collect = (value, output = []) => {
    if (Array.isArray(value)) {
      if (value.length && value.every((item) => item && typeof item === "object" && !Array.isArray(item))) output.push(...value);
      for (const item of value) collect(item, output);
    } else if (value && typeof value === "object") {
      for (const child of Object.values(value)) collect(child, output);
    }
    return output;
  };
  const rows = collect(parsed);
  const encoded = rows.find((row) => typeof row[field] === "string")?.[field];
  assert.equal(typeof encoded, "string", `Expected JSON result field '${field}' for SQL: ${sql}`);
  return JSON.parse(encoded);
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
  const sqlValue = (value) => value === null ? "NULL" : typeof value === "number" ? (Number.isFinite(value) ? String(value) : value > 0 ? "1e999" : "-1e999") : "'" + String(value).replace(/'/g, "''") + "'";
  return `INSERT INTO "Property" (${columns.map((name) => `"${name}"`).join(", ")}) VALUES (${columns.map((name) => sqlValue(values[name])).join(", ")})`;
}

execute(`INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES ('${userId}','Parity Fixture','${userId}@example.invalid','2026-12-04T00:00:00.000Z','synthetic-only')`);
try {
  execute(propertyInsert(propertyId));

  // Exercise the actual social-consent D1 schema and the consent-atomic generated-reel finalize predicate.
  const consentId = `consent-${randomUUID()}`;
  const activeUploadId = `active-upload-${randomUUID()}`;
  const revokedUploadId = `revoked-upload-${randomUUID()}`;
  const activeReelId = `active-reel-${randomUUID()}`;
  const revokedReelId = `revoked-reel-${randomUUID()}`;
  const now = "2026-12-09T12:00:00.000Z";
  const expiry = "2026-12-09T12:05:00.000Z";
  const consentUpsert = (approved, version, consentedAt, revokedAt) =>
    `INSERT INTO "SocialMarketingConsent" ("id","propertyId","ownerId","approved","consentVersion","consentedAt","revokedAt","createdAt","updatedAt")
      VALUES ('${consentId}','${propertyId}','${userId}',${approved},'${version}',${consentedAt ? `'${consentedAt}'` : "NULL"},${revokedAt ? `'${revokedAt}'` : "NULL"},'${now}','${now}')
      ON CONFLICT("propertyId") DO UPDATE SET
        "ownerId"=excluded."ownerId",
        "approved"=excluded."approved",
        "consentVersion"=excluded."consentVersion",
        "consentedAt"=CASE WHEN excluded."approved"=1 THEN excluded."consentedAt" ELSE "SocialMarketingConsent"."consentedAt" END,
        "revokedAt"=CASE WHEN excluded."approved"=1 THEN NULL ELSE excluded."revokedAt" END,
        "updatedAt"=excluded."updatedAt"
      WHERE "SocialMarketingConsent"."ownerId"=excluded."ownerId"`;
  const consentState = () => queryJsonRows(
    `SELECT json_object('approved',"approved",'consentVersion',"consentVersion",'consentedAt',"consentedAt",'revokedAt',"revokedAt")
      AS rows FROM "SocialMarketingConsent" WHERE "propertyId"='${propertyId}' AND "ownerId"='${userId}'`,
    "rows"
  );

  execute(consentUpsert(1, "1.0", now, null));
  assert.deepEqual(consentState(), { approved: 1, consentVersion: "1.0", consentedAt: now, revokedAt: null },
    "Owner grant must persist current consent version and timestamp");

  execute(`INSERT INTO "PropertyGeneratedReelUploadIntent" ("id","propertyId","ownerId","objectKey","contentType","status","expiresAt","createdAt")
    VALUES ('${activeUploadId}','${propertyId}','${userId}','properties/${propertyId}/generated-reels/${activeUploadId}.mp4','video/mp4','PENDING','${expiry}','${now}');
    UPDATE "PropertyGeneratedReelUploadIntent" SET "status"='COMPLETED',"completedAt"='${now}',"byteSize"=1024
      WHERE "id"='${activeUploadId}' AND "propertyId"='${propertyId}' AND "ownerId"='${userId}'
        AND "status"='PENDING' AND "expiresAt">'${now}'
        AND EXISTS (SELECT 1 FROM "Property" p JOIN "SocialMarketingConsent" s
          ON s."propertyId"=p."id" AND s."ownerId"=p."ownerId"
          WHERE p."id"='${propertyId}' AND p."ownerId"='${userId}'
            AND s."approved"=1 AND s."revokedAt" IS NULL AND s."consentVersion"='1.0');
    INSERT INTO "PropertyGeneratedReel" ("id","propertyId","ownerId","objectKey","contentType","byteSize","status","createdAt","updatedAt")
      SELECT '${activeReelId}','${propertyId}','${userId}','properties/${propertyId}/generated-reels/${activeUploadId}.mp4','video/mp4',1024,'AVAILABLE','${now}','${now}' WHERE changes()=1`);
  const activeFinalize = queryJsonRows(
    `SELECT json_object('intentStatus',(SELECT "status" FROM "PropertyGeneratedReelUploadIntent" WHERE "id"='${activeUploadId}'),
      'reelCount',(SELECT COUNT(*) FROM "PropertyGeneratedReel" WHERE "id"='${activeReelId}')) AS rows`, "rows");
  assert.deepEqual(activeFinalize, { intentStatus: "COMPLETED", reelCount: 1 },
    "Active consent must permit atomic generated-reel finalization");

  execute(consentUpsert(0, "1.0", null, "2026-12-09T12:01:00.000Z"));
  assert.deepEqual(consentState(), { approved: 0, consentVersion: "1.0", consentedAt: now, revokedAt: "2026-12-09T12:01:00.000Z" },
    "Revocation must preserve grant history and set revokedAt");
  execute(`INSERT INTO "PropertyGeneratedReelUploadIntent" ("id","propertyId","ownerId","objectKey","contentType","status","expiresAt","createdAt")
    VALUES ('${revokedUploadId}','${propertyId}','${userId}','properties/${propertyId}/generated-reels/${revokedUploadId}.mp4','video/mp4','PENDING','${expiry}','${now}');
    UPDATE "PropertyGeneratedReelUploadIntent" SET "status"='COMPLETED',"completedAt"='${now}',"byteSize"=1024
      WHERE "id"='${revokedUploadId}' AND "propertyId"='${propertyId}' AND "ownerId"='${userId}'
        AND "status"='PENDING' AND "expiresAt">'${now}'
        AND EXISTS (SELECT 1 FROM "Property" p JOIN "SocialMarketingConsent" s
          ON s."propertyId"=p."id" AND s."ownerId"=p."ownerId"
          WHERE p."id"='${propertyId}' AND p."ownerId"='${userId}'
            AND s."approved"=1 AND s."revokedAt" IS NULL AND s."consentVersion"='1.0');
    INSERT INTO "PropertyGeneratedReel" ("id","propertyId","ownerId","objectKey","contentType","byteSize","status","createdAt","updatedAt")
      SELECT '${revokedReelId}','${propertyId}','${userId}','properties/${propertyId}/generated-reels/${revokedUploadId}.mp4','video/mp4',1024,'AVAILABLE','${now}','${now}' WHERE changes()=1`);
  const revokedFinalize = queryJsonRows(
    `SELECT json_object('intentStatus',(SELECT "status" FROM "PropertyGeneratedReelUploadIntent" WHERE "id"='${revokedUploadId}'),
      'reelCount',(SELECT COUNT(*) FROM "PropertyGeneratedReel" WHERE "id"='${revokedReelId}')) AS rows`, "rows");
  assert.deepEqual(revokedFinalize, { intentStatus: "PENDING", reelCount: 0 },
    "Revocation racing finalization must leave intent pending and must not create a reel");

  execute(consentUpsert(1, "1.0", "2026-12-09T12:02:00.000Z", null));
  const regranted = consentState();
  assert.deepEqual(regranted, { approved: 1, consentVersion: "1.0", consentedAt: "2026-12-09T12:02:00.000Z", revokedAt: null },
    "Re-grant must establish a new consent timestamp and clear revocation");
  execute(consentUpsert(1, "0.9", now, null));
  assert.equal(consentState().consentVersion, "0.9", "The D1 ledger must preserve a stale version for fail-closed policy checks");
  assert.equal(consentState().approved, 1, "Stale consent version remains auditable but is not current policy consent");
  execute(consentUpsert(1, "1.0", "2026-12-09T12:03:00.000Z", null));

  const propertyDefaults = queryJsonRows(
    `SELECT json_group_array(json_object(
      'transactionType', "transactionType",
      'documentReviewStatus', "documentReviewStatus",
      'priceNegotiable', "priceNegotiable",
      'dailyRentEnabled', "dailyRentEnabled",
      'balconies', "balconies",
      'floor', "floor",
      'totalFloors', "totalFloors",
      'parking', "parking",
      'petFriendly', "petFriendly",
      'isAvailable', "isAvailable",
      'isVerified', "isVerified",
      'lifecycleStatus', "lifecycleStatus",
      'displayOrder', "displayOrder",
      'viewCount', "viewCount"
    )) AS rows FROM "Property" WHERE "id" = '${propertyId}'`,
    "rows"
  );
  assert.deepEqual(propertyDefaults, [{
    transactionType: "RENT",
    documentReviewStatus: "NOT_SUBMITTED",
    priceNegotiable: 0,
    dailyRentEnabled: 0,
    balconies: 0,
    floor: 0,
    totalFloors: 0,
    parking: 0,
    petFriendly: 0,
    isAvailable: 1,
    isVerified: 0,
    lifecycleStatus: "DRAFT",
    displayOrder: 0,
    viewCount: 0
  }], "Property database defaults differ from the canonical D1 contract");
  expectConstraintFailure("invalid Property transactionType", propertyInsert(`${propertyId}-bad-type`, { transactionType: "NOT_A_TRANSACTION" }));
  expectConstraintFailure("invalid Property documentReviewStatus", propertyInsert(`${propertyId}-bad-review-status`, { documentReviewStatus: "NOT_A_STATUS" }));
  expectConstraintFailure("invalid Property propertyType", propertyInsert(`${propertyId}-bad-property-type`, { propertyType: "NOT_A_PROPERTY_TYPE" }));
  expectConstraintFailure("invalid Property furnishing", propertyInsert(`${propertyId}-bad-furnishing`, { furnishing: "NOT_A_FURNISHING" }));
  expectConstraintFailure("invalid Property lifecycleStatus", propertyInsert(`${propertyId}-bad-lifecycle`, { lifecycleStatus: "NOT_A_LIFECYCLE" }));
  // Nullable Prisma fields must preserve SQL NULL rather than coercing it to zero.
  const nullablePropertyId = `${propertyId}-nullable-numerics`;
  execute(propertyInsert(nullablePropertyId, {
    askingPricePaise: null,
    leaseTermMonths: null,
    leaseRenewalTerms: null,
    landArea: null,
    roadAccess: null,
    zoning: null,
    layoutApprovalDetails: null,
    surveyReference: null,
    dailyRentPaise: null,
    landmark: null,
    latitudeMicrodegrees: null,
    locality: null,
    longitudeMicrodegrees: null,
    videoUrl: null,
    videoPublicId: null
  }));
  const nullableNumericValues = queryJsonRows(
    `SELECT json_object(
      'askingPricePaise', "askingPricePaise",
      'leaseTermMonths', "leaseTermMonths",
      'leaseRenewalTerms', "leaseRenewalTerms",
      'landArea', "landArea",
      'roadAccess', "roadAccess",
      'zoning', "zoning",
      'layoutApprovalDetails', "layoutApprovalDetails",
      'surveyReference', "surveyReference",
      'dailyRentPaise', "dailyRentPaise",
      'landmark', "landmark",
      'latitudeMicrodegrees', "latitudeMicrodegrees",
      'locality', "locality",
      'longitudeMicrodegrees', "longitudeMicrodegrees",
      'videoUrl', "videoUrl",
      'videoPublicId', "videoPublicId"
    ) AS rows FROM "Property" WHERE "id" = '${nullablePropertyId}'`,
    "rows"
  );
  assert.deepEqual(nullableNumericValues, {
    askingPricePaise: null,
    leaseTermMonths: null,
    leaseRenewalTerms: null,
    landArea: null,
    roadAccess: null,
    zoning: null,
    layoutApprovalDetails: null,
    surveyReference: null,
    dailyRentPaise: null,
    landmark: null,
    latitudeMicrodegrees: null,
    locality: null,
    longitudeMicrodegrees: null,
    videoUrl: null,
    videoPublicId: null
  }, "Nullable Property numeric fields must preserve explicit SQL NULL values");
  execute(`DELETE FROM "Property" WHERE "id" = '${nullablePropertyId}'`);
  // Exercise both sides of every explicit numeric CHECK boundary in the migration.
  expectConstraintFailure("Property pricePaise upper bound", propertyInsert(`${propertyId}-bad-price-high`, { pricePaise: 10000000000 }));
  expectConstraintFailure("Property pricePaise lower bound", propertyInsert(`${propertyId}-bad-price-low`, { pricePaise: -10000000000 }));
  expectConstraintFailure("Property askingPricePaise upper bound", propertyInsert(`${propertyId}-bad-asking-price-high`, { askingPricePaise: 1000000000000 }));
  expectConstraintFailure("Property askingPricePaise lower bound", propertyInsert(`${propertyId}-bad-asking-price-low`, { askingPricePaise: -1000000000000 }));
  expectConstraintFailure("Property dailyRentPaise upper bound", propertyInsert(`${propertyId}-bad-daily-rent-high`, { dailyRentPaise: 10000000000 }));
  expectConstraintFailure("Property dailyRentPaise lower bound", propertyInsert(`${propertyId}-bad-daily-rent-low`, { dailyRentPaise: -10000000000 }));
  expectConstraintFailure("Property securityDepositPaise upper bound", propertyInsert(`${propertyId}-bad-deposit-high`, { securityDepositPaise: 10000000000 }));
  expectConstraintFailure("Property securityDepositPaise lower bound", propertyInsert(`${propertyId}-bad-deposit-low`, { securityDepositPaise: -10000000000 }));
  expectConstraintFailure("Property latitudeMicrodegrees upper bound", propertyInsert(`${propertyId}-bad-latitude-high`, { latitudeMicrodegrees: 90000001 }));
  expectConstraintFailure("Property latitudeMicrodegrees lower bound", propertyInsert(`${propertyId}-bad-latitude-low`, { latitudeMicrodegrees: -90000001 }));
  expectConstraintFailure("Property longitudeMicrodegrees upper bound", propertyInsert(`${propertyId}-bad-longitude-high`, { longitudeMicrodegrees: 180000001 }));
  expectConstraintFailure("Property longitudeMicrodegrees lower bound", propertyInsert(`${propertyId}-bad-longitude-low`, { longitudeMicrodegrees: -180000001 }));
  expectConstraintFailure("Property area non-finite upper bound", propertyInsert(`${propertyId}-bad-area-infinite`, { area: 1e309 }));
  expectConstraintFailure("Property landArea non-finite upper bound", propertyInsert(`${propertyId}-bad-land-area-infinite`, { landArea: 1e309 }));
  expectConstraintFailure("Property siteFrontage non-finite upper bound", propertyInsert(`${propertyId}-bad-frontage-infinite`, { siteFrontage: 1e309 }));
  // Inclusive endpoints must remain valid; these fixtures catch accidentally narrowed CHECK bounds.
  execute(propertyInsert(`${propertyId}-numeric-upper-inclusive`, {
    pricePaise: 9999999999,
    askingPricePaise: 999999999999,
    dailyRentPaise: 9999999999,
    securityDepositPaise: 9999999999,
    latitudeMicrodegrees: 90000000,
    longitudeMicrodegrees: 180000000,
    area: 1.7976931348623157e308,
    landArea: 1.7976931348623157e308,
    siteFrontage: 1.7976931348623157e308
  }));
  execute(propertyInsert(`${propertyId}-numeric-lower-inclusive`, {
    pricePaise: -9999999999,
    askingPricePaise: -999999999999,
    dailyRentPaise: -9999999999,
    securityDepositPaise: -9999999999,
    latitudeMicrodegrees: -90000000,
    longitudeMicrodegrees: -180000000,
    area: -1.7976931348623157e308,
    landArea: -1.7976931348623157e308,
    siteFrontage: -1.7976931348623157e308
  }));
  execute(`DELETE FROM "Property" WHERE "id" IN ('${propertyId}-numeric-upper-inclusive','${propertyId}-numeric-lower-inclusive')`);
  expectConstraintFailure("Property owner foreign key", propertyInsert(`${propertyId}-bad-owner`, { ownerId: "missing-user-fixture" }));

  execute(`INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES ('${propertyId}-image','${objectKey}','${propertyId}')`);
  const imageDefaults = queryJsonRows(
    `SELECT json_group_array(json_object('isPrimary', "isPrimary", 'displayOrder', "displayOrder", 'section', "section")) AS rows FROM "PropertyImage" WHERE "id" = '${propertyId}-image'`,
    "rows"
  );
  assert.deepEqual(imageDefaults, [{ isPrimary: 0, displayOrder: 0, section: "OTHER" }], "PropertyImage database defaults differ from the canonical D1 contract");
  const imageCreatedAt = queryJsonRows(
    `SELECT json_object('createdAt', "createdAt") AS rows FROM "PropertyImage" WHERE "id" = '${propertyId}-image'`,
    "rows"
  );
  assert.equal(typeof imageCreatedAt.createdAt, "string", "PropertyImage.createdAt must have a database timestamp default");
  assert.ok(Number.isFinite(Date.parse(imageCreatedAt.createdAt)), "PropertyImage.createdAt default must be a valid timestamp");
  expectConstraintFailure(
    "PropertyImage section enum",
    `INSERT INTO "PropertyImage" ("id","objectKey","propertyId","section") VALUES ('${propertyId}-bad-section','properties/parity/bad-section.webp','${propertyId}','NOT_A_SECTION')`
  );
  expectConstraintFailure(
    "PropertyImage unique objectKey",
    `INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES ('${propertyId}-duplicate-image','${objectKey}','${propertyId}')`
  );
  expectConstraintFailure(
    "PropertyImage Property foreign key",
    `INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES ('${propertyId}-orphan-image','properties/parity/orphan-image.webp','missing-property-fixture')`
  );

  expectConstraintFailure(
    "PropertyTermsAcceptance Property foreign key",
    `INSERT INTO "PropertyTermsAcceptance" ("id","propertyId","ownerId","termsVersion") VALUES ('${propertyId}-orphan-property-terms','missing-property-fixture','${userId}','terms-test')`
  );
  expectConstraintFailure(
    "PropertyTermsAcceptance owner foreign key",
    `INSERT INTO "PropertyTermsAcceptance" ("id","propertyId","ownerId","termsVersion") VALUES ('${propertyId}-orphan-owner-terms','${propertyId}','missing-user-fixture','terms-test')`
  );

  // PropertyAmenity links a Property to a shared Amenity lookup row.
  execute(`INSERT INTO "Amenity" ("id","name") VALUES ('${amenityId}','Parity Amenity ${amenityId}')`);
  execute(`INSERT INTO "PropertyAmenity" ("propertyId","amenityId") VALUES ('${propertyId}','${amenityId}')`);
  const amenityLink = queryJsonRows(
    `SELECT json_group_array(json_object('propertyId', "propertyId", 'amenityId', "amenityId")) AS rows
     FROM "PropertyAmenity" WHERE "propertyId" = '${propertyId}' AND "amenityId" = '${amenityId}'`,
    "rows"
  );
  assert.deepEqual(amenityLink, [{ propertyId, amenityId }], "PropertyAmenity must preserve the Property/Amenity association");
  expectConstraintFailure(
    "PropertyAmenity composite primary key",
    `INSERT INTO "PropertyAmenity" ("propertyId","amenityId") VALUES ('${propertyId}','${amenityId}')`
  );
  expectConstraintFailure(
    "PropertyAmenity Amenity foreign key",
    `INSERT INTO "PropertyAmenity" ("propertyId","amenityId") VALUES ('${propertyId}','missing-amenity-fixture')`
  );
  expectConstraintFailure(
    "Amenity unique name",
    `INSERT INTO "Amenity" ("id","name") VALUES ('${amenityId}-duplicate','Parity Amenity ${amenityId}')`
  );
  execute(`DELETE FROM "Amenity" WHERE "id" = '${amenityId}'`);
  const amenityDeleteCascade = queryJsonRows(
    `SELECT json_object('links', COUNT(*)) AS rows FROM "PropertyAmenity" WHERE "propertyId" = '${propertyId}' AND "amenityId" = '${amenityId}'`,
    "rows"
  );
  assert.deepEqual(amenityDeleteCascade, { links: 0 }, "Deleting an Amenity must cascade its PropertyAmenity link");
  execute(`INSERT INTO "Amenity" ("id","name") VALUES ('${amenityId}','Parity Amenity ${amenityId}')`);
  execute(`INSERT INTO "PropertyAmenity" ("propertyId","amenityId") VALUES ('${propertyId}','${amenityId}')`);

  // Every submission/resubmission is an append-only acceptance event.
  execute(`INSERT INTO "PropertyTermsAcceptance" ("id","propertyId","ownerId","termsVersion","acceptedAt") VALUES
    ('${propertyId}-terms-v1','${propertyId}','${userId}','terms-2026-01','2026-12-04T10:00:00.000Z'),
    ('${propertyId}-terms-v2','${propertyId}','${userId}','terms-2026-02','2026-12-04T10:05:00.000Z')`);
  const acceptanceHistory = queryJsonRows(
    `SELECT json_group_array(json_object('termsVersion', "termsVersion", 'acceptedAt', "acceptedAt")) AS rows
     FROM (SELECT "termsVersion", "acceptedAt" FROM "PropertyTermsAcceptance"
       WHERE "propertyId" = '${propertyId}' ORDER BY "acceptedAt" ASC)`,
    "rows"
  );
  assert.deepEqual(acceptanceHistory, [
    { termsVersion: "terms-2026-01", acceptedAt: "2026-12-04T10:00:00.000Z" },
    { termsVersion: "terms-2026-02", acceptedAt: "2026-12-04T10:05:00.000Z" }
  ], "PropertyTermsAcceptance must preserve each terms version and acceptance timestamp");
  execute(`INSERT INTO "PropertyTermsAcceptance" ("id","propertyId","ownerId","termsVersion") VALUES
    ('${propertyId}-terms-default-time','${propertyId}','${userId}','terms-default-time')`);
  const defaultAcceptanceTime = queryJsonRows(
    `SELECT json_object('acceptedAt', "acceptedAt") AS rows FROM "PropertyTermsAcceptance"
     WHERE "id" = '${propertyId}-terms-default-time'`,
    "rows"
  );
  assert.equal(typeof defaultAcceptanceTime.acceptedAt, "string", "PropertyTermsAcceptance.acceptedAt must default in the database");
  assert.ok(Number.isFinite(Date.parse(defaultAcceptanceTime.acceptedAt)), "PropertyTermsAcceptance.acceptedAt default must be a valid timestamp");

  // Property-owned records cascade; the shared owner User must remain.
  execute(`DELETE FROM "Property" WHERE "id" = '${propertyId}'`);
  const cascadedChildren = queryJsonRows(
    `SELECT json_object(
      'termsAcceptances', (SELECT COUNT(*) FROM "PropertyTermsAcceptance" WHERE "propertyId" = '${propertyId}'),
      'images', (SELECT COUNT(*) FROM "PropertyImage" WHERE "propertyId" = '${propertyId}'),
      'amenityLinks', (SELECT COUNT(*) FROM "PropertyAmenity" WHERE "propertyId" = '${propertyId}')
    ) AS rows`,
    "rows"
  );
  assert.deepEqual(cascadedChildren, {
    termsAcceptances: 0,
    images: 0,
    amenityLinks: 0
  }, "Deleting Property must cascade its terms acceptance history and image metadata");
  const retainedOwner = queryJsonRows(
    `SELECT json_array(json_object('id', "id")) AS rows FROM "User" WHERE "id" = '${userId}'`,
    "rows"
  );
  assert.deepEqual(retainedOwner, [{ id: userId }], "Deleting Property must not delete the shared owner User");
  const retainedAmenity = queryJsonRows(
    `SELECT json_array(json_object('id', "id")) AS rows FROM "Amenity" WHERE "id" = '${amenityId}'`,
    "rows"
  );
  assert.deepEqual(retainedAmenity, [{ id: amenityId }], "Deleting Property must not delete the shared Amenity lookup row");

  // Deleting the owning User intentionally cascades through its Property graph.
  const ownerCascadePropertyId = `${propertyId}-owner-cascade`;
  execute(propertyInsert(ownerCascadePropertyId));
  execute(`INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES
    ('${ownerCascadePropertyId}-image','properties/parity/${ownerCascadePropertyId}.webp','${ownerCascadePropertyId}')`);
  execute(`INSERT INTO "PropertyTermsAcceptance" ("id","propertyId","ownerId","termsVersion") VALUES
    ('${ownerCascadePropertyId}-terms','${ownerCascadePropertyId}','${userId}','terms-owner-cascade')`);

  // Updating a Property primary key must propagate to every dependent row.
  const updatedPropertyId = `${ownerCascadePropertyId}-updated`;
  execute(`UPDATE "Property" SET "id" = '${updatedPropertyId}' WHERE "id" = '${ownerCascadePropertyId}'`);
  const propertyUpdateCascade = queryJsonRows(
    `SELECT json_object(
      'propertyId', (SELECT "id" FROM "Property" WHERE "id" = '${updatedPropertyId}'),
      'imagePropertyId', (SELECT "propertyId" FROM "PropertyImage" WHERE "id" = '${ownerCascadePropertyId}-image'),
      'termsPropertyId', (SELECT "propertyId" FROM "PropertyTermsAcceptance" WHERE "id" = '${ownerCascadePropertyId}-terms')
    ) AS rows`,
    "rows"
  );
  assert.deepEqual(propertyUpdateCascade, {
    propertyId: updatedPropertyId,
    imagePropertyId: updatedPropertyId,
    termsPropertyId: updatedPropertyId
  }, "Updating Property.id must cascade to PropertyImage and PropertyTermsAcceptance");

  // Updating a shared User primary key must propagate to Property and terms history.
  const updatedUserId = `${userId}-updated`;
  execute(`UPDATE "User" SET "id" = '${updatedUserId}' WHERE "id" = '${userId}'`);
  const userUpdateCascade = queryJsonRows(
    `SELECT json_object(
      'propertyOwnerId', (SELECT "ownerId" FROM "Property" WHERE "id" = '${updatedPropertyId}'),
      'termsOwnerId', (SELECT "ownerId" FROM "PropertyTermsAcceptance" WHERE "id" = '${ownerCascadePropertyId}-terms')
    ) AS rows`,
    "rows"
  );
  assert.deepEqual(userUpdateCascade, {
    propertyOwnerId: updatedUserId,
    termsOwnerId: updatedUserId
  }, "Updating User.id must cascade to Property.ownerId and PropertyTermsAcceptance.ownerId");
  execute(`UPDATE "User" SET "id" = '${userId}' WHERE "id" = '${updatedUserId}'`);

  execute(`DELETE FROM "User" WHERE "id" = '${userId}'`);
  const ownerCascade = queryJsonRows(
    `SELECT json_object(
      'properties', (SELECT COUNT(*) FROM "Property" WHERE "id" = '${updatedPropertyId}'),
      'images', (SELECT COUNT(*) FROM "PropertyImage" WHERE "propertyId" = '${updatedPropertyId}'),
      'termsAcceptances', (SELECT COUNT(*) FROM "PropertyTermsAcceptance" WHERE "propertyId" = '${updatedPropertyId}')
    ) AS rows`,
    "rows"
  );
  assert.deepEqual(ownerCascade, { properties: 0, images: 0, termsAcceptances: 0 },
    "Deleting an owner User must cascade through its Property and Property-owned records");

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
      "PropertyImage unique objectKey",
      "Property and PropertyImage database defaults",
      "append-only PropertyTermsAcceptance version/timestamp history",
      "SocialMarketingConsent grant/revoke/re-grant lifecycle",
      "D1 generated-reel finalization succeeds only with active current consent",
      "revocation racing finalization leaves intent pending and creates no reel",
      "Property-owned child cascade with shared User and Amenity retention",
      "PropertyAmenity association and cascade",
      "PropertyAmenity composite primary key",
      "PropertyAmenity Amenity foreign key",
      "Amenity unique name"
    ]
  }, null, 2));
} finally {
  execute(`DELETE FROM "Property" WHERE "id" = '${propertyId}'`);
  execute(`DELETE FROM "User" WHERE "id" = '${userId}'`);
  execute(`DELETE FROM "Amenity" WHERE "id" = '${amenityId}'`);
}
