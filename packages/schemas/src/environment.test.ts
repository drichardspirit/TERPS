import { describe, expect, it } from "vitest";
import { parseEnvironment } from "./environment.js";

describe("parseEnvironment", () => {
  it("applies safe development defaults", () => {
    expect(parseEnvironment({})).toMatchObject({
      NODE_ENV: "development",
      PORT: 3000,
    });
  });

  it("rejects malformed URLs and invalid ports", () => {
    expect(() => parseEnvironment({ PORT: "70000" })).toThrow();
    expect(() => parseEnvironment({ DATABASE_URL: "not a url" })).toThrow();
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
    });
  });
});
