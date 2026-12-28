import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";

const workerRoot = path.resolve(import.meta.dirname, "..");
const manifest = JSON.parse(await readFile(path.join(workerRoot, "docs/d1-prisma-property-parity-manifest.json"), "utf8"));
const database = "rentitease-worker-prototype-local";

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
  ], { cwd: workerRoot, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
  const parsed = JSON.parse(stdout);
  const rows = collectRows(parsed);
  if (!rows.length) throw new Error(`Wrangler returned no structured rows for SQL: ${sql}`);
  return rows;
}

function jsonRows(sql, field) {
  const result = query(sql);
  const encoded = result.find((row) => typeof row[field] === "string")?.[field];
  if (typeof encoded !== "string") throw new Error(`Expected JSON aggregate field '${field}' for SQL: ${sql}`);
  return JSON.parse(encoded);
}

const catalog = jsonRows(
  "SELECT json_group_array(json_object('type', type, 'name', name, 'tbl_name', tbl_name, 'sql', sql)) AS catalog FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
  "catalog"
);
const tableNames = new Set(catalog.filter((row) => row.type === "table").map((row) => row.name));
const propertyTables = [
  manifest.currentD1PropertyGraph.parent.table,
  ...manifest.currentD1PropertyGraph.dependants.map((item) => item.table)
];
for (const table of propertyTables) {
  assert.ok(tableNames.has(table), `Local migrated D1 catalog is missing ${table}`);
}

const graph = [];
for (const table of propertyTables) {
  // Read a table's columns, foreign keys, indexes, and index columns in one
  // SQLite statement. This avoids spawning Wrangler once per individual index.
  const sql = `SELECT json_object(
    'columns', (
      SELECT json_group_array(json_object(
        'cid', cid, 'name', name, 'type', type,
        'notnull', "notnull", 'dflt_value', dflt_value, 'pk', pk
      )) FROM pragma_table_info('${table}')
    ),
    'foreignKeys', (
      SELECT json_group_array(json_object(
        'id', id, 'seq', seq, 'table', "table", 'from', "from",
        'to', "to", 'on_update', on_update, 'on_delete', on_delete, 'match', "match"
      )) FROM pragma_foreign_key_list('${table}')
    ),
    'indexes', (
      SELECT json_group_array(json_object(
        'seq', ix.seq, 'name', ix.name, 'unique', ix."unique",
        'origin', ix.origin, 'partial', ix.partial,
        'columns', (
          SELECT json_group_array(index_column.name)
          FROM (
            SELECT name FROM pragma_index_info(ix.name) ORDER BY seqno
          ) AS index_column
        )
      ))
      FROM pragma_index_list('${table}') AS ix
    )
  ) AS graph`;
  const result = query(sql);
  const encoded = result.find((row) => typeof row.graph === "string")?.graph;
  if (typeof encoded !== "string") {
    throw new Error(`Wrangler returned no catalog graph for ${table}`);
  }
  const inspected = JSON.parse(encoded);
  const indexColumns = Object.fromEntries(
    inspected.indexes.map((index) => [index.name, index.columns ?? []])
  );
  graph.push({
    table,
    columns: inspected.columns ?? [],
    foreignKeys: inspected.foreignKeys ?? [],
    indexes: inspected.indexes ?? [],
    indexColumns
  });
}
for (const item of graph) {
  const expected = manifest.currentD1PropertyGraph.catalogExpectations?.[item.table];
  assert.ok(expected, `Missing catalog expectations for ${item.table}`);
  assert.deepEqual(item.columns.map((column) => column.name), expected.columns, `Column order/name inventory differs for ${item.table}`);
  assert.equal(item.columns.length, expected.columnCount, `Column count differs for ${item.table}`);
  if (expected.columnContracts) {
    for (const [name, contract] of Object.entries(expected.columnContracts)) {
      const actual = item.columns.find((column) => column.name === name);
      assert.ok(actual, `Missing contracted column ${item.table}.${name}`);
      assert.equal(String(actual.type).toUpperCase(), contract.type, `Declared type mismatch for ${item.table}.${name}`);
      assert.equal(actual.notnull, contract.notnull, `Nullability mismatch for ${item.table}.${name}`);
      assert.equal(actual.pk, contract.pk, `Primary-key ordinal mismatch for ${item.table}.${name}`);
      if (Object.hasOwn(contract, "default")) {
        assert.equal(actual.dflt_value, contract.default, `Default value mismatch for ${item.table}.${name}`);
      }
    }
  }
  assert.equal(item.foreignKeys.length, expected.foreignKeyCount, `Unexpected foreign-key count for ${item.table}`);
  const namedIndexes = item.indexes
    .map((index) => index.name)
    .filter((name) => !name.startsWith("sqlite_autoindex_"))
    .sort();
  assert.deepEqual(namedIndexes, [...expected.indexes].sort(), `Named index inventory differs for ${item.table}`);
  if (expected.indexColumns) {
    for (const [name, columns] of Object.entries(expected.indexColumns)) {
      assert.deepEqual(item.indexColumns[name], columns, `Index column/order mismatch for ${item.table}.${name}`);
    }
  }
  if (expected.primaryKeyColumns) {
    const primaryKey = item.columns.filter((column) => column.pk > 0).sort((a, b) => a.pk - b.pk).map((column) => column.name);
    assert.deepEqual(primaryKey, expected.primaryKeyColumns, `Primary-key column/order mismatch for ${item.table}`);
  }
  if (expected.uniqueIndexes) {
    for (const [constraintName, columns] of Object.entries(expected.uniqueIndexes)) {
      const matchingIndexes = item.indexes.filter((index) =>
        index.unique === 1 &&
        JSON.stringify(item.indexColumns[index.name]) === JSON.stringify(columns)
      );
      assert.equal(matchingIndexes.length, 1, `Expected exactly one unique index for ${item.table} constraint ${constraintName}`);
    }
  }
  if (expected.checkConstraints?.length) {
    const createSql = catalog.find((entry) => entry.type === "table" && entry.name === item.table)?.sql;
    assert.ok(createSql, `Missing sqlite_master CREATE TABLE SQL for ${item.table}`);
    const normalizeSql = (value) => String(value).replace(/\s+/g, " ").toLowerCase();
    const normalizedCreateSql = normalizeSql(createSql);
    for (const fragment of expected.checkConstraints) {
      assert.ok(
        normalizedCreateSql.includes(normalizeSql(fragment)),
        `Missing CHECK constraint fragment on ${item.table}: ${fragment}`
      );
    }
  }
}

function normalizeAction(value) {
  return String(value ?? "").toUpperCase().replace(/\s+/g, " ");
}
for (const [parent, expected] of [
  [manifest.currentD1PropertyGraph.parent.table, manifest.currentD1PropertyGraph.parent.references],
  ...manifest.currentD1PropertyGraph.dependants.map((item) => [item.table, item.foreignKeys])
]) {
  const actual = graph.find((item) => item.table === parent).foreignKeys;
  for (const fk of expected) {
    const [from, targetColumn] = fk.target ? fk.target.split(".") : [null, null];
    const matched = actual.find((candidate) =>
      candidate.from === (fk.column) &&
      candidate.table === (fk.target ? from : fk.table) &&
      candidate.to === (fk.target ? targetColumn : fk.targetColumn)
    );
    assert.ok(matched, `Missing FK ${parent}.${fk.column} -> ${fk.target ?? `${fk.table}.${fk.targetColumn}`}`);
    assert.equal(normalizeAction(matched.on_delete), normalizeAction(fk.onDelete), `Unexpected ON DELETE for ${parent}.${fk.column}`);
    assert.equal(normalizeAction(matched.on_update), normalizeAction(fk.onUpdate), `Unexpected ON UPDATE for ${parent}.${fk.column}`);
  }
}

const report = {
  status: "ok",
  database: "isolated local Wrangler D1 only",
  catalogObjects: catalog.length,
  tableCount: tableNames.size,
  inspectedPropertyGraph: graph,
  foreignKeyCheck: jsonRows("SELECT json_group_array(json_object('table', `table`, 'rowid', rowid, 'parent', parent, 'fkid', fkid)) AS rows FROM pragma_foreign_key_check", "rows")
};
assert.equal(report.foreignKeyCheck.length, 0, "Local D1 catalog has foreign-key violations");
console.log(JSON.stringify(report, null, 2));
