import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const migrationsDirectory = path.resolve("packages/database/drizzle");
const sqlFiles = [];

async function collectSqlFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectSqlFiles(entryPath);
    } else if (entry.isFile() && entry.name.endsWith(".sql")) {
      sqlFiles.push(entryPath);
    }
  }
}

await collectSqlFiles(migrationsDirectory);

for (const migrationPath of sqlFiles) {
  const migrationStat = await stat(migrationPath);
  if (!migrationStat.isFile() || (await readFile(migrationPath, "utf8")).trim().length === 0) {
    throw new Error(
      `Migration must be a non-empty SQL file: ${path.relative(process.cwd(), migrationPath)}`,
    );
  }
}

const privacyMigrationPath = path.join(migrationsDirectory, "0003_private_terps_tables.sql");
const privacyMigration = await readFile(privacyMigrationPath, "utf8");
for (const table of [
  "auth_sessions",
  "telegram_auth_replays",
  "telegram_bot_sessions",
  "telegram_request_events",
  "telegram_voice_consents",
  "telegram_webhook_inbox",
  "users",
]) {
  if (!privacyMigration.includes(`public.${table}`)) {
    throw new Error(`Privacy migration must protect public.${table}`);
  }
}
if (
  !privacyMigration.includes("ENABLE ROW LEVEL SECURITY") ||
  !privacyMigration.includes("FROM PUBLIC") ||
  !privacyMigration.includes("'anon', 'authenticated', 'service_role'")
) {
  throw new Error("Privacy migration must enable RLS and revoke Supabase Data API role access");
}

const readMeta = async (name) =>
  JSON.parse(await readFile(path.join(migrationsDirectory, "meta", name + ".json"), "utf8"));
const [journal, previous, current] = await Promise.all(
  ["_journal", "0003_snapshot", "0004_snapshot"].map(readMeta),
);
const step = journal.entries[4];
if (
  step?.tag !== "0004_paper_sandbox" ||
  step.idx !== 4 ||
  step.when <= journal.entries[3].when ||
  current.prevId !== previous.id ||
  current.id === previous.id
)
  throw Error("Invalid sandbox migration chain");
const sandbox = await readFile(path.join(migrationsDirectory, "0004_paper_sandbox.sql"), "utf8");
for (const table of ["paper_accounts", "paper_positions", "paper_events"]) {
  const definition = current.tables["public." + table];
  if (
    !definition?.isRLSEnabled ||
    sandbox.split('CREATE TABLE public."' + table + '"').length !== 2 ||
    !sandbox.includes('ALTER TABLE public."' + table + '" ENABLE ROW LEVEL SECURITY')
  )
    throw Error("Sandbox table mismatch " + table);
  for (const field of Object.keys(definition.columns))
    if (
      !sandbox
        .split('CREATE TABLE public."' + table + '"')[1]
        .split(");")[0]
        .includes('"' + field + '"')
    )
      throw Error("Missing sandbox field " + field);
}
for (const key of [
  "paper_seed_once",
  "paper_direction",
  "paper_details",
  "paper_terms",
  "paper_event_position",
  "paper_once",
])
  if (!sandbox.includes(key) || !JSON.stringify(current.tables).includes(key))
    throw Error("Missing sandbox guard " + key);
if (
  !sandbox.includes("REVOKE ALL ON SEQUENCE public.paper_events_seq_seq FROM PUBLIC") ||
  !sandbox.includes("REVOKE ALL ON SEQUENCE public.paper_events_seq_seq FROM %I") ||
  !sandbox.includes("'anon','authenticated','service_role'")
)
  throw Error("Sandbox sequence revocations missing");

console.info(`Migration check passed (${sqlFiles.length} non-empty SQL migrations present).`);
