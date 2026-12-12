import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const PEM_CERTIFICATE_PATTERN =
  /-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\r\n]+\s+-----END CERTIFICATE-----/g;
const BASE64_CERTIFICATE_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const MAX_BASE64_CERTIFICATE_LENGTH = 64_000;

function validateCaCertificate(certificate: Buffer): Buffer {
  const pem = certificate.toString("utf8");
  if (!Buffer.from(pem, "utf8").equals(certificate)) {
    throw new Error("Configured database CA certificate is not valid UTF-8");
  }

  const certificateBlocks = pem.match(PEM_CERTIFICATE_PATTERN) ?? [];
  const remainingPem = pem.replace(PEM_CERTIFICATE_PATTERN, "").trim();
  if (certificateBlocks.length === 0 || remainingPem.length > 0) {
    throw new Error("Configured database CA certificate is not valid PEM");
  }

  for (const block of certificateBlocks) {
    let parsedCertificate: X509Certificate;
    try {
      parsedCertificate = new X509Certificate(block);
    } catch {
      throw new Error("Configured database CA certificate is not a valid X.509 certificate");
    }
    if (!parsedCertificate.ca) {
      throw new Error("Configured database certificate is not a certificate authority");
    }
    const now = Date.now();
    if (
      !Number.isFinite(Date.parse(parsedCertificate.validFrom)) ||
      !Number.isFinite(Date.parse(parsedCertificate.validTo)) ||
      Date.parse(parsedCertificate.validFrom) > now ||
      Date.parse(parsedCertificate.validTo) <= now
    ) {
      throw new Error("Configured database CA certificate is not currently valid");
    }
  }

  return certificate;
}

export function isLoopbackDatabaseHost(hostname: string): boolean {
  const normalizedHostname = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return ["localhost", "127.0.0.1", "::1"].includes(normalizedHostname);
}

export function getDatabaseTlsOptions(
  hostname: string,
  configuredCaPath = process.env.DATABASE_CA_CERT_PATH?.trim(),
  configuredCaBase64 = process.env.DATABASE_CA_CERT_BASE64?.trim(),
): { rejectUnauthorized: true; ca?: Buffer } | undefined {
  if (isLoopbackDatabaseHost(hostname)) return undefined;

  if (configuredCaPath && configuredCaBase64) {
    throw new Error("Configure only one database CA certificate source");
  }

  if (configuredCaBase64) {
    if (
      configuredCaBase64.length > MAX_BASE64_CERTIFICATE_LENGTH ||
      !BASE64_CERTIFICATE_PATTERN.test(configuredCaBase64)
    ) {
      throw new Error("Configured database CA certificate is not valid Base64");
    }
    const caCertificate = Buffer.from(configuredCaBase64, "base64");
    if (caCertificate.length === 0 || caCertificate.toString("base64") !== configuredCaBase64) {
      caCertificate.fill(0);
      throw new Error("Configured database CA certificate is not valid Base64");
    }
    try {
      return { rejectUnauthorized: true, ca: validateCaCertificate(caCertificate) };
    } catch (error) {
      caCertificate.fill(0);
      throw error;
    }
  }

  if (!configuredCaPath) return { rejectUnauthorized: true };

  const caPath = isAbsolute(configuredCaPath)
    ? configuredCaPath
    : resolve(repositoryRoot, configuredCaPath);
  let caCertificate: Buffer;
  try {
    caCertificate = readFileSync(caPath);
  } catch {
    throw new Error("Configured database CA certificate could not be read");
  }

  return { rejectUnauthorized: true, ca: validateCaCertificate(caCertificate) };
}
