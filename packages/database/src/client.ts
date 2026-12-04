import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type Database = NodePgDatabase<typeof schema>;
export type DatabaseConnection = { db: Database; pool: Pool };

const globalDatabase = globalThis as typeof globalThis & {
  longTailDatabaseConnection?: DatabaseConnection;
};

export function getDatabaseConnection(databaseUrl = process.env.DATABASE_URL): DatabaseConnection {
  if (!databaseUrl) throw new Error("Database configuration is required");
  if (globalDatabase.longTailDatabaseConnection) return globalDatabase.longTailDatabaseConnection;

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  const connection = { db: drizzle(pool, { schema }), pool };
  globalDatabase.longTailDatabaseConnection = connection;
  return connection;
}
