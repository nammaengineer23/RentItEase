import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const workerRoot = path.resolve(import.meta.dirname, "..");
const database = "rentitease-worker-prototype-local";
const migrationsDir = path.join(workerRoot, "migrations");
const migrationFiles = (await readdir(migrationsDir))
  .filter((name) => name.endsWith(".sql"))
  .sort();

function collectRows(value, output = []) {
  if (Array.isArray(value)) {
    if (value.length && value.every((item) => item && typeof item === "object" && !Array.isArray(item))) output.push(...value);
    for (const item of value) collectRows(item, output);
  } else if (value && typeof value === "object") {
    for (const child of Object.values(value)) collectRows(child, output);
  }
  return output;
}

function query(sql) {
  const stdout = execFileSync("npx", [
    "wrangler", "d1", "execute", database, "--local", "--json", "--command", sql
  ], { cwd: workerRoot, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  const rows = collectRows(JSON.parse(stdout));
  if (!rows.length) throw new Error(`Wrangler returned no structured rows for SQL: ${sql}`);
  return rows;
}

function jsonRows(sql, field) {
  const row = query(sql).find((item) => typeof item[field] === "string");
  assert.ok(row, `Missing JSON result field '${field}' for SQL: ${sql}`);
  return JSON.parse(row[field]);
}

assert.equal(migrationFiles.length, 44, "Expected all 44 source-controlled SQL migrations");
const applied = jsonRows(
  "SELECT json_group_array(name) AS names FROM (SELECT name FROM d1_migrations ORDER BY name)",
  "names"
);
assert.equal(applied.length, migrationFiles.length, "Applied D1 migration count differs from source migration count");
assert.deepEqual([...applied].sort(), migrationFiles, "Applied D1 migration names differ from source files");

const objects = jsonRows(
  "SELECT json_group_array(json_object('type',type,'name',name,'tableName',tbl_name,'sql',sql)) AS objects FROM (SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name)",
  "objects"
);
const tables = objects.filter((item) => item.type === "table");
const indexes = objects.filter((item) => item.type === "index");
const tableNames = new Set(tables.map((item) => item.name));

const requiredTables = [
  "User", "UserSettings", "AppFeedback", "UserDevice", "Notification",
  "RefreshToken", "PasswordResetToken", "OtpCode", "AdminAuditLog",
  "NotificationOutbox", "NotificationOutboxDelivery", "Property",
  "PropertyTermsAcceptance", "PropertyImage", "PropertyMediaUploadIntent",
  "PropertyOriginalVideoAsset", "PropertyGeneratedReel",
  "PropertyGeneratedReelUploadIntent", "PropertyReelRenderJob",
  "SocialMarketingConsent", "YouTubeOAuthCredential", "YouTubeOAuthAuditEvent",
  "YouTubeOAuthAuthorizationSession", "YoutubePublicationAttempt",
  "PropertyMediaOrphanCleanupJob", "PropertyMediaMultipartSession",
  "PropertyMediaMultipartPart", "PropertyMediaMultipartPartClaim"
];
for (const name of requiredTables) assert.ok(tableNames.has(name), `Missing canonical D1 table ${name}`);

const graph = [];
for (let offset = 0; offset < tables.length; offset += 8) {
  const batch = tables.slice(offset, offset + 8);
  const graphQuery = batch.map((item) => {
    const escaped = item.name.replaceAll("'", "''");
    const tableLiteral = item.name.replaceAll("'", "''");
    return `SELECT json_object(
      'table','${tableLiteral}',
      'columns',(SELECT json_group_array(json_object(
        'cid',cid,'name',name,'type',type,'notnull',"notnull",'default',dflt_value,'pk',pk
      )) FROM pragma_table_info('${escaped}')),
      'foreignKeys',(SELECT json_group_array(json_object(
        'id',id,'seq',seq,'table',"table",'from',"from",'to',"to",
        'onUpdate',on_update,'onDelete',on_delete,'match',"match"
      )) FROM pragma_foreign_key_list('${escaped}')),
      'indexes',(SELECT json_group_array(json_object(
        'name',name,'unique',"unique",'origin',origin,'partial',partial
      )) FROM pragma_index_list('${escaped}'))
    ) AS graph`;
  }).join(" UNION ALL ");
  const batchRows = query(graphQuery).map((row) => {
    assert.equal(typeof row.graph, "string", "Missing catalog graph row");
    const detail = JSON.parse(row.graph);
    return {
      table: detail.table,
      columns: detail.columns ?? [],
      foreignKeys: detail.foreignKeys ?? [],
      indexes: detail.indexes ?? [],
      createSql: tables.find((item) => item.name === detail.table)?.sql ?? null
    };
  });
  graph.push(...batchRows);
}
assert.equal(graph.length, tables.length, "Did not inspect every migrated D1 table");
const foreignKeyViolations = jsonRows(
  "SELECT json_group_array(json_object('table',\u0060table\u0060,'rowid',rowid,'parent',parent,'fkid',fkid)) AS violations FROM pragma_foreign_key_check",
  "violations"
);
assert.equal(foreignKeyViolations.length, 0, "D1 foreign_key_check returned violations");

// These tables intentionally outlive their User/Property source rows so a
// recovery worker can safely finish or reconcile an interrupted media operation.
for (const name of ["PropertyMediaOrphanCleanupJob", "PropertyMediaMultipartSession"]) {
  const item = graph.find((entry) => entry.table === name);
  assert.equal(item.foreignKeys.length, 0, `${name} must remain independent of cascading account/property rows`);
}
assert.ok(
  graph.find((entry) => entry.table === "PropertyMediaMultipartPart").foreignKeys.some((fk) =>
    fk.table === "PropertyMediaMultipartSession" && fk.onDelete === "CASCADE"
  ),
  "Multipart parts must cascade with their durable session"
);

// Emit the full schema inventory, including implicit/explicit indexes and FK actions.
// The report is intentionally local-only and contains schema metadata, never row data.
console.log(JSON.stringify({
  status: "ok",
  scope: "isolated Wrangler local D1; no remote database or R2 binding used",
  sourceMigrationCount: migrationFiles.length,
  appliedMigrationCount: applied.length,
  appliedMigrations: applied,
  tableCount: tables.length,
  explicitAndImplicitIndexCount: indexes.length,
  tables: graph,
  foreignKeyViolations
}, null, 2));
