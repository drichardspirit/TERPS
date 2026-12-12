import { X509Certificate } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { rootCertificates } from "node:tls";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { type DatabaseConnection, getDatabaseConnection } from "./client.js";

const testCaCertificate = rootCertificates.find((certificate) => {
  const parsed = new X509Certificate(certificate);
  const now = Date.now();
  return parsed.ca && Date.parse(parsed.validFrom) <= now && Date.parse(parsed.validTo) > now;
});

if (!testCaCertificate) throw new Error("Node must provide a currently valid test CA");

const globalDatabase = globalThis as typeof globalThis & {
  terpsDatabaseConnection?: DatabaseConnection;
};
const temporaryDirectories: string[] = [];

function configuredCaCertificate(pool: Pool): Buffer {
  const ssl = pool.options.ssl;
  if (!ssl || typeof ssl === "boolean" || !ssl.ca) {
    throw new Error("Expected a CA certificate in the database TLS configuration");
  }
  return Buffer.from(ssl.ca as Buffer);
}

afterEach(async () => {
  await globalDatabase.terpsDatabaseConnection?.pool.end();
  delete globalDatabase.terpsDatabaseConnection;
  delete process.env.DATABASE_CA_CERT_PATH;
  delete process.env.DATABASE_CA_CERT_BASE64;

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("getDatabaseConnection TLS configuration", () => {
  it("loads a repository-relative CA path and keeps certificate verification enabled", () => {
    const directory = mkdtempSync(join(tmpdir(), "terps-db-ca-"));
    temporaryDirectories.push(directory);
    const certificatePath = join(directory, "test-ca.crt");
    writeFileSync(certificatePath, testCaCertificate, "utf8");

    const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
    process.env.DATABASE_CA_CERT_PATH = relative(repositoryRoot, certificatePath);
    const { pool } = getDatabaseConnection(
      "postgresql://test:test@db.example.invalid:5432/postgres?sslmode=disable",
    );

    expect(pool.options.ssl).toMatchObject({
      rejectUnauthorized: true,
    });
    expect(configuredCaCertificate(pool)).toEqual(Buffer.from(testCaCertificate));
  });

  it("loads a Base64 CA certificate in memory and keeps certificate verification enabled", () => {
    process.env.DATABASE_CA_CERT_BASE64 = Buffer.from(testCaCertificate).toString("base64");
    const connection = getDatabaseConnection(
      "postgresql://test:test@db.example.invalid:6543/postgres",
    );

    expect(connection.pool.options.ssl).toMatchObject({ rejectUnauthorized: true });
    expect(configuredCaCertificate(connection.pool)).toEqual(Buffer.from(testCaCertificate));
  });

  it("rejects an unreadable configured CA path without echoing the path", () => {
    const missingPath = "./path-that-does-not-exist-for-test.crt";
    process.env.DATABASE_CA_CERT_PATH = missingPath;

    expect(() =>
      getDatabaseConnection("postgresql://test:test@db.example.invalid:5432/postgres"),
    ).toThrow("Configured database CA certificate could not be read");
  });

  it("rejects a configured file that is not a valid CA PEM without echoing its contents", () => {
    const directory = mkdtempSync(join(tmpdir(), "terps-db-ca-"));
    temporaryDirectories.push(directory);
    writeFileSync(join(directory, "not-a-certificate.crt"), "test-only-invalid-content", "utf8");
    const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
    process.env.DATABASE_CA_CERT_PATH = relative(
      repositoryRoot,
      join(directory, "not-a-certificate.crt"),
    );

    expect(() =>
      getDatabaseConnection("postgresql://test:test@db.example.invalid:5432/postgres"),
    ).toThrow("Configured database CA certificate is not valid PEM");
  });

  it("rejects malformed Base64 certificate data without echoing it", () => {
    const certificate = Buffer.from("not a certificate").toString("base64");
    process.env.DATABASE_CA_CERT_BASE64 = certificate;
    let errorMessage = "";

    try {
      getDatabaseConnection("postgresql://test:test@db.example.invalid:5432/postgres");
    } catch (error) {
      if (error instanceof Error) errorMessage = error.message;
    }

    expect(errorMessage).toBe("Configured database CA certificate is not valid PEM");
    expect(errorMessage).not.toContain(certificate);
  });

  it("rejects configuring both CA certificate sources", () => {
    process.env.DATABASE_CA_CERT_PATH = "./prod-ca-2021.crt";
    process.env.DATABASE_CA_CERT_BASE64 = Buffer.from(testCaCertificate).toString("base64");

    expect(() =>
      getDatabaseConnection("postgresql://test:test@db.example.invalid:5432/postgres"),
    ).toThrow("Configure only one database CA certificate source");
  });
});
