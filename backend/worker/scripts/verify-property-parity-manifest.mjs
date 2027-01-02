import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const workerRoot = path.resolve(import.meta.dirname, "..");
const backendRoot = path.resolve(workerRoot, "..");
const manifestPath = path.join(workerRoot, "docs/d1-prisma-property-parity-manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const prismaSchema = await readFile(path.join(backendRoot, "prisma/schema.prisma"), "utf8");
const workerPrismaSchema = await readFile(path.join(workerRoot, "prisma/schema.prisma"), "utf8");
const migrationDir = path.join(workerRoot, "migrations");
const migrationFiles = (await readdir(migrationDir)).filter((name) => name.endsWith(".sql")).sort();
const migrationSql = await Promise.all(migrationFiles.map((name) => readFile(path.join(migrationDir, name), "utf8")));
const allMigrationSql = migrationSql.join("\n");

assert.equal(manifest.status, "prototype_inventory_not_migration_approval");
assert.equal(manifest.manifestVersion, 1);


function scalarFields(schema, modelName) {
  const modelNames = new Set([...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => match[1]));
  const block = schema.match(new RegExp("^model\\s+" + modelName + "\\s*\\{([\\s\\S]*?)^\\}", "m"));
  assert.ok(block, "Missing Prisma model: " + modelName);
  return new Map(block[1].split("\n").flatMap((line) => {
    const field = line.match(/^\s*(\w+)\s+([\w]+)(\?)?(?:\s|$)/);
    if (!field || modelNames.has(field[2])) return [];
    return [[field[1], { name: field[1], type: field[2], optional: Boolean(field[3]), attributes: line.slice(field[0].length).trim() }]];
  }));
}

const canonicalPropertyFields = scalarFields(prismaSchema, "Property");
const workerPropertyFields = scalarFields(workerPrismaSchema, "Property");
const declaredMappings = manifest.propertyScalarParity?.renamedFields ?? [];
const canonicalMapped = new Set(declaredMappings.map((item) => item.canonical));
const workerMapped = new Set(declaredMappings.map((item) => item.worker));
const canonicalOnly = [...canonicalPropertyFields.keys()].filter((name) => !workerPropertyFields.has(name));
const workerOnly = [...workerPropertyFields.keys()].filter((name) => !canonicalPropertyFields.has(name));
assert.deepEqual(canonicalOnly.sort(), [...canonicalMapped].sort(),
  "Canonical Property scalar fields changed; update explicit scalar parity mappings");
assert.deepEqual(workerOnly.sort(), [...workerMapped].sort(),
  "Worker Property scalar fields changed; update explicit scalar parity mappings");

for (const [name, canonical] of canonicalPropertyFields) {
  if (workerPropertyFields.has(name)) {
    const worker = workerPropertyFields.get(name);
    assert.equal(worker.optional, canonical.optional,
      "Property nullability drift for shared field " + name);
  }
}
for (const mapping of declaredMappings) {
  const canonical = canonicalPropertyFields.get(mapping.canonical);
  const worker = workerPropertyFields.get(mapping.worker);
  assert.ok(canonical, "Mapped canonical Property field is missing: " + mapping.canonical);
  assert.ok(worker, "Mapped Worker Property field is missing: " + mapping.worker);
  assert.equal(canonical.type, mapping.canonicalType, "Canonical type changed for " + mapping.canonical);
  assert.equal(worker.type, mapping.workerType, "Worker type changed for " + mapping.worker);
  assert.equal(canonical.optional, mapping.optional, "Canonical nullability changed for " + mapping.canonical);
  assert.equal(worker.optional, mapping.optional, "Worker nullability changed for " + mapping.worker);
}

const workerModelBlocks = [...workerPrismaSchema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
const workerModelNames = new Set(workerModelBlocks.map((match) => match[1]));
for (const table of [
  manifest.currentD1PropertyGraph.parent.table,
  ...manifest.currentD1PropertyGraph.dependants.map((item) => item.table),
  ...(manifest.currentD1PropertyGraph.workerOnlyDependants ?? []).map((item) => item.table)
]) {
  const model = workerModelBlocks.find((match) => match[1] === table);
  assert.ok(model, `Worker Prisma schema is missing D1 table model: ${table}`);
  const prismaColumns = model[2].split("\n").flatMap((line) => {
    const field = line.match(/^\s*(\w+)\s+([\w]+)(?:\?)?(?:\s|$)/);
    if (!field || field[1].startsWith("@@")) return [];
    if (workerModelNames.has(field[2])) return [];
    return [field[1]];
  });
  const expectedColumns = manifest.currentD1PropertyGraph.catalogExpectations[table].columns;
  assert.deepEqual(prismaColumns, expectedColumns, `Worker Prisma scalar fields differ from D1 catalog for ${table}`);
}


function sqlColumnsForTable(sql, table) {
  assert.match(table, /^[A-Za-z0-9_]+$/, "Unexpected D1 table identifier");
  const escaped = table;
  const create = sql.match(new RegExp('CREATE\\s+TABLE\\s+"?' + escaped + '"?\\s*\\(([\\s\\S]*?)\\n\\);', "i"));
  assert.ok(create, "Missing CREATE TABLE statement for " + table);
  const columns = new Map(create[1].split("\n").flatMap((line) => {
    const column = line.match(/^\s*"([^"]+)"\s+([A-Z]+)\b(.*)$/i);
    if (!column) return [];
    return [[column[1], {
      type: column[2].toUpperCase(),
      optional: !/\bNOT\s+NULL\b/i.test(column[3]),
      primaryKey: /\bPRIMARY\s+KEY\b/i.test(column[3]),
      defaultValue: column[3].match(/\bDEFAULT\s+('(?:''|[^'])*'|[^\s,]+)/i)?.[1] ?? null
    }]];
  }));
  // Include additive D1 migrations so schema parity reflects the final catalog,
  // not only the original CREATE TABLE statement.
  const alterPattern = new RegExp(
    'ALTER\\s+TABLE\\s+"?' + escaped + '"?\\s+ADD\\s+COLUMN\\s+"?([A-Za-z0-9_]+)"?\\s+([A-Z]+)\\b([^;]*);',
    "gi"
  );
  for (const alter of sql.matchAll(alterPattern)) {
    const name = alter[1];
    assert.ok(!columns.has(name), "Duplicate D1 column migration for " + table + "." + name);
    columns.set(name, {
      type: alter[2].toUpperCase(),
      optional: !/\bNOT\s+NULL\b/i.test(alter[3]),
      primaryKey: false,
      defaultValue: alter[3].match(/\bDEFAULT\s+('(?:''|[^'])*'|[^\s,]+)/i)?.[1] ?? null
    });
  }
  return columns;
}

function expectedSqlType(prismaType, enumNames) {
  if (enumNames.has(prismaType)) return "TEXT";
  return ({
    String: "TEXT",
    BigInt: "BIGINT",
    Boolean: "BOOLEAN",
    Int: "INTEGER",
    Float: "REAL",
    DateTime: "DATETIME",
    Json: "TEXT"
  })[prismaType] ?? null;
}

const enumNames = new Set([...workerPrismaSchema.matchAll(/^enum\s+(\w+)\s*\{/gm)].map((match) => match[1]));
const d1Tables = [
  manifest.currentD1PropertyGraph.parent.table,
  ...manifest.currentD1PropertyGraph.dependants.map((item) => item.table)
];
for (const table of d1Tables) {
  const prismaFields = scalarFields(workerPrismaSchema, table);
  const sqlFields = sqlColumnsForTable(allMigrationSql, table);
  assert.deepEqual([...sqlFields.keys()], [...prismaFields.keys()],
    "D1 migration column inventory differs from Worker Prisma model for " + table);
  for (const [name, field] of prismaFields) {
    const sql = sqlFields.get(name);
    const expectedType = expectedSqlType(field.type, enumNames);
    assert.ok(expectedType, "Add SQL type mapping for Prisma type " + field.type + " (" + table + "." + name + ")");
    assert.equal(sql.type, expectedType,
      "D1 SQL declared type differs from Worker Prisma type for " + table + "." + name);
    assert.equal(sql.optional, field.optional,
      "D1 SQL nullability differs from Worker Prisma for " + table + "." + name);
    const defaultMatch = field.attributes.match(/@default\((now\(\)|cuid\(\)|uuid\(\)|"[^"]*"|[^()]*)\)/);
    let expectedDefault = null;
    if (defaultMatch) {
      const value = defaultMatch[1].trim();
      if (value === "now()") expectedDefault = "CURRENT_TIMESTAMP";
      else if (value === "true") expectedDefault = "1";
      else if (value === "false") expectedDefault = "0";
      else if (/^-?\d+(?:\.\d+)?$/.test(value)) expectedDefault = value;
      else if (/^"[^"]*"$/.test(value)) expectedDefault = "'" + value.slice(1, -1).replace(/'/g, "''") + "'";
      else if (/^[A-Za-z_]\w*$/.test(value)) expectedDefault = "'" + value + "'";
      else if (value !== "cuid()" && value !== "uuid()") {
        assert.fail("Add explicit D1 default mapping for " + table + "." + name + ": " + value);
      }
    }
    assert.equal(sql.defaultValue, expectedDefault,
      "D1 SQL default differs from Worker Prisma for " + table + "." + name);
    const isSingleColumnPrimaryKey = /@id\b/.test(field.attributes);
    assert.equal(sql.primaryKey, isSingleColumnPrimaryKey,
      "D1 inline primary-key declaration differs from Worker Prisma for " + table + "." + name);
  }
}

const modelBlocks = [...prismaSchema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
const prismaModels = new Set(modelBlocks.map((match) => match[1]));
const dependencyModels = new Set(manifest.prismaPropertyDependencyGraph.models);
for (const model of dependencyModels) {
  assert.ok(prismaModels.has(model), `Dependency graph references missing Prisma model: ${model}`);
}
const actualDependencyEdges = [];
for (const model of modelBlocks.filter((item) => dependencyModels.has(item[1]))) {
  for (const line of model[2].split("\n")) {
    const field = line.match(/^\s*(\w+)\s+([\w]+)\??\s+@relation/);
    const relation = line.match(/@relation(?:\("([^"]+)"\))?\((.*)\)/);
    if (!field || !relation) continue;
    const args = relation[2];
    const fields = args.match(/fields:\s*\[([^\]]+)\]/)?.[1]?.replace(/\s/g, "").split(",") ?? [];
    const references = args.match(/references:\s*\[([^\]]+)\]/)?.[1]?.replace(/\s/g, "").split(",") ?? [];
    if (!fields.length || !references.length) continue;
    actualDependencyEdges.push({
      model: model[1],
      field: field[1],
      target: field[2],
      relationName: relation[1] ?? null,
      fields,
      references,
      onDelete: args.match(/onDelete:\s*(\w+)/)?.[1] ?? "DEFAULT",
      onUpdate: args.match(/onUpdate:\s*(\w+)/)?.[1] ?? "DEFAULT"
    });
  }
}
actualDependencyEdges.sort((a, b) => (a.model + "." + a.field).localeCompare(b.model + "." + b.field));
assert.deepEqual(
  actualDependencyEdges,
  manifest.prismaPropertyDependencyGraph.edges,
  "Update the manifest when the Prisma Property dependency graph changes"
);
const actualDirectPropertyDependants = modelBlocks
  .filter((match) => match[1] !== "Property" && /^\s*\w+\s+Property\??\s+@relation/m.test(match[2]))
  .map((match) => match[1])
  .sort();
const currentTables = [
  manifest.currentD1PropertyGraph.parent.table,
  ...manifest.currentD1PropertyGraph.dependants.map((item) => item.table),
  ...(manifest.currentD1PropertyGraph.workerOnlyDependants ?? []).map((item) => item.table),
];
for (const table of currentTables) {
  assert.match(allMigrationSql, new RegExp('CREATE\\s+TABLE\\s+"?' + table + '"?', "i"), `D1 migration history no longer creates expected table: ${table}`);
}
for (const source of manifest.sources.currentD1PropertyMigrations) {
  const fileName = path.basename(source);
  assert.ok(migrationFiles.includes(fileName), `Missing migration source: ${fileName}`);
}

const declaredDirectPropertyDependants = [
  ...manifest.currentD1PropertyGraph.dependants.map((item) => item.table),
  ...(manifest.prismaPropertyDirectDependantsCreatedByCurrentWorkerMigrations ?? []),
  ...manifest.prismaPropertyDirectDependantsNotYetCreatedByCurrentWorkerMigrations,
].sort();
assert.deepEqual(
  declaredDirectPropertyDependants,
  actualDirectPropertyDependants,
  "Update the manifest when the Prisma Property direct-dependency graph changes"
);

const prismaOnlyModels = [
  ...manifest.prismaPropertyDirectDependantsNotYetCreatedByCurrentWorkerMigrations,
  ...manifest.prismaPropertyTransitiveDependantsNotYetCreatedByCurrentWorkerMigrations,
];
for (const model of prismaOnlyModels) {
  assert.ok(prismaModels.has(model), `Manifest references missing Prisma model: ${model}`);
  assert.doesNotMatch(allMigrationSql, new RegExp('CREATE\\s+TABLE\\s+"?' + model + '"?', "i"), `Manifest says ${model} is absent, but a Worker migration creates it`);
}

assert.ok(prismaModels.has("Property"), "Canonical Prisma Property model is missing");
assert.ok(prismaModels.has("PropertyAmenity"), "Canonical Prisma PropertyAmenity model is missing");
assert.ok(workerModelNames.has("PropertyTermsAcceptance"), "Worker Prisma PropertyTermsAcceptance model is missing");
assert.ok(prismaModels.has("PropertyImage"), "Canonical Prisma PropertyImage model is missing");

console.log(JSON.stringify({
  status: "ok",
  manifest: path.relative(workerRoot, manifestPath),
  currentD1PropertyTables: currentTables,
  propertyScalarParity: { canonicalScalarFields: canonicalPropertyFields.size, workerScalarFields: workerPropertyFields.size, renamedFields: declaredMappings.length, sharedNullabilityChecked: canonicalPropertyFields.size - canonicalOnly.length },
  PrismaPropertyDependantsNotInWorkerMigrationHistory: prismaOnlyModels,
  migrationsInspected: migrationFiles.length,
  schemaModelsInspected: prismaModels.size,
  scope: "static source/migration inventory only; no remote D1 introspection"
}, null, 2));
