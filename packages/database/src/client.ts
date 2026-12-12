import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";
import { getDatabaseTlsOptions, isLoopbackDatabaseHost } from "./tls.js";

export type Database = NodePgDatabase<typeof schema>;
export type DatabaseConnection = { db: Database; pool: Pool };

const globalDatabase = globalThis as typeof globalThis & {
  terpsDatabaseConnection?: DatabaseConnection;
};

export function getDatabaseConnection(databaseUrl = process.env.DATABASE_URL): DatabaseConnection {
  if (!databaseUrl) throw new Error("Database configuration is required");
  if (globalDatabase.terpsDatabaseConnection) return globalDatabase.terpsDatabaseConnection;

  const connectionUrl = new URL(databaseUrl);
  const hostname = connectionUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isLoopback = isLoopbackDatabaseHost(hostname);
  if (
    !isLoopback &&
    ["sslcert", "sslkey", "sslrootcert"].some((parameter) =>
      connectionUrl.searchParams.has(parameter),
    )
  ) {
    throw new Error("Custom database TLS certificates are not supported by this connection pool");
  }
  if (!isLoopback) {
    // pg parses SSL query parameters after options; strip them so they cannot disable verification.
    connectionUrl.searchParams.delete("ssl");
    connectionUrl.searchParams.delete("sslmode");
    connectionUrl.searchParams.delete("uselibpqcompat");
  }
  const ssl = getDatabaseTlsOptions(hostname);
  // Supabase transaction pooling does not support named prepared statements.
  // Keep database queries unnamed unless transaction-pooler compatibility is revalidated.
  const pool = new Pool({
    connectionString: isLoopback ? databaseUrl : connectionUrl.toString(),
    ...(ssl ? { ssl } : {}),
    // Vercel Functions can create many isolated pools; cap each process at one connection.
    max: 1,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  const connection = { db: drizzle(pool, { schema }), pool };
  globalDatabase.terpsDatabaseConnection = connection;
  return connection;
}
