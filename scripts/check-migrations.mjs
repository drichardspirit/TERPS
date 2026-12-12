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

console.info(`Migration check passed (${sqlFiles.length} non-empty SQL migrations present).`);
