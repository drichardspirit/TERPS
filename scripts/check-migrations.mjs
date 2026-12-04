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

console.info(`Migration check passed (${sqlFiles.length} non-empty SQL migrations present).`);
