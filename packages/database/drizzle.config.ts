import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "drizzle-kit";
import { getDatabaseTlsOptions, isLoopbackDatabaseHost } from "./src/tls.js";

const localEnvironmentFile = new URL("../../.env", import.meta.url);
if (existsSync(localEnvironmentFile)) loadEnvFile(localEnvironmentFile);

function getDatabaseCredentials(databaseUrl: string) {
  const connectionUrl = new URL(databaseUrl);
  const hostname = connectionUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !isLoopbackDatabaseHost(hostname) &&
    ["sslcert", "sslkey", "sslrootcert"].some((parameter) =>
      connectionUrl.searchParams.has(parameter),
    )
  ) {
    throw new Error("Configure database CA trust with DATABASE_CA_CERT_PATH");
  }

  return {
    host: hostname,
    port: Number(connectionUrl.port || 5432),
    user: decodeURIComponent(connectionUrl.username),
    password: decodeURIComponent(connectionUrl.password),
    database: decodeURIComponent(connectionUrl.pathname.replace(/^\/+/, "")),
    ssl: getDatabaseTlsOptions(hostname) ?? false,
  };
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./packages/database/src/schema.ts",
  out: "./packages/database/drizzle",
  ...(process.env.DATABASE_URL
    ? { dbCredentials: getDatabaseCredentials(process.env.DATABASE_URL) }
    : {}),
});
