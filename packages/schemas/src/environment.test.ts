import { describe, expect, it } from "vitest";
import { parseEnvironment } from "./environment.js";

describe("parseEnvironment", () => {
  it("applies safe development defaults", () => {
    expect(parseEnvironment({})).toMatchObject({
      NODE_ENV: "development",
      PORT: 3000,
      WORKER_PORT: 3001,
      LOCAL_AUTH_ENABLED: false,
      TELEGRAM_BOT_ENABLED: false,
      AI_PROVIDER: "openai",
      OPENAI_MODEL: "gpt-4o-mini",
      SPEECH_PROVIDER: "deepgram",
      DEEPGRAM_MODEL: "nova-3",
    });
  });

  it("requires local demo auth to be explicitly enabled", () => {
    expect(parseEnvironment({ LOCAL_AUTH_ENABLED: "true" }).LOCAL_AUTH_ENABLED).toBe(true);
    expect(parseEnvironment({ LOCAL_AUTH_ENABLED: "false" }).LOCAL_AUTH_ENABLED).toBe(false);
    expect(() => parseEnvironment({ LOCAL_AUTH_ENABLED: "yes" })).toThrow();
  });

  it("rejects malformed URLs and invalid ports", () => {
    expect(() => parseEnvironment({ PORT: "70000" })).toThrow();
    expect(() => parseEnvironment({ WORKER_PORT: "nope" })).toThrow();
    expect(() => parseEnvironment({ DATABASE_URL: "not a url" })).toThrow();
  });

  it("accepts an optional database CA certificate path and rejects an empty path", () => {
    expect(
      parseEnvironment({ DATABASE_CA_CERT_PATH: "./prod-ca-2021.crt" }).DATABASE_CA_CERT_PATH,
    ).toBe("./prod-ca-2021.crt");
    expect(() => parseEnvironment({ DATABASE_CA_CERT_PATH: " " })).toThrow(
      "Invalid environment configuration: DATABASE_CA_CERT_PATH",
    );
  });

  it("accepts a Base64 database CA certificate and rejects malformed or conflicting sources", () => {
    expect(parseEnvironment({ DATABASE_CA_CERT_BASE64: "Y2VydA==" }).DATABASE_CA_CERT_BASE64).toBe(
      "Y2VydA==",
    );
    expect(() => parseEnvironment({ DATABASE_CA_CERT_BASE64: "not base64" })).toThrow(
      "Invalid environment configuration: DATABASE_CA_CERT_BASE64",
    );
    expect(() =>
      parseEnvironment({
        DATABASE_CA_CERT_PATH: "./prod-ca-2021.crt",
        DATABASE_CA_CERT_BASE64: "Y2VydA==",
      }),
    ).toThrow("Invalid environment configuration: DATABASE_CA_CERT_BASE64");
  });

  it("reports invalid field names without exposing environment values", () => {
    const secret = "do-not-echo-this-secret";
    let errorMessage = "";

    try {
      parseEnvironment({ TELEGRAM_BOT_TOKEN: secret, PORT: "invalid" });
    } catch (error) {
      if (error instanceof Error) errorMessage = error.message;
    }

    expect(errorMessage).toBe("Invalid environment configuration: PORT");
    expect(errorMessage).not.toContain(secret);
  });

  it("preserves provider selection without requiring credentials", () => {
    expect(parseEnvironment({ AI_PROVIDER: "mock", SPEECH_PROVIDER: "mock" })).toMatchObject({
      AI_PROVIDER: "mock",
      SPEECH_PROVIDER: "mock",
      COINGECKO_API_PLAN: "demo",
    });
    expect(parseEnvironment({ COINGECKO_API_PLAN: "pro" }).COINGECKO_API_PLAN).toBe("pro");
    expect(() => parseEnvironment({ COINGECKO_API_PLAN: "enterprise" })).toThrow(
      "Invalid environment configuration: COINGECKO_API_PLAN",
    );
    expect(parseEnvironment({ AI_PROVIDER: "groq" })).toMatchObject({
      AI_PROVIDER: "groq",
      GROQ_MODEL: "openai/gpt-oss-20b",
    });
  });

  it("keeps Telegram processing disabled by default and requires a strong configured webhook secret", () => {
    expect(parseEnvironment({}).TELEGRAM_BOT_ENABLED).toBe(false);
    expect(() => parseEnvironment({ TELEGRAM_WEBHOOK_SECRET: "too-short" })).toThrow(
      "Invalid environment configuration: TELEGRAM_WEBHOOK_SECRET",
    );
    expect(() =>
      parseEnvironment({ TELEGRAM_WEBHOOK_SECRET: "a-secure-test-webhook-secret-value!" }),
    ).toThrow("Invalid environment configuration: TELEGRAM_WEBHOOK_SECRET");
    expect(
      parseEnvironment({ TELEGRAM_WEBHOOK_SECRET: "a-secure-test-webhook-secret-value" })
        .TELEGRAM_WEBHOOK_SECRET,
    ).toBe("a-secure-test-webhook-secret-value");
  });
});
