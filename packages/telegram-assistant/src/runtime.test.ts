import { parseEnvironment } from "@terps/schemas";
import { describe, expect, it } from "vitest";
import { createTelegramAssistantRuntime } from "./runtime.js";

function productionEnvironment(overrides: NodeJS.ProcessEnv = {}) {
  return parseEnvironment({
    NODE_ENV: "production",
    TELEGRAM_BOT_ENABLED: "true",
    TELEGRAM_BOT_TOKEN: "test-telegram-token",
    TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret-with-at-least-32-characters",
    TERPS_MINI_APP_URL: "https://terps.example",
    MARKET_DATA_PROVIDER: "demo-fixture",
    AI_PROVIDER: "groq",
    GROQ_API_KEY: "test-analysis-key",
    ...overrides,
  });
}

describe("createTelegramAssistantRuntime speech configuration", () => {
  it("keeps text handling available when the Vercel webhook explicitly allows missing speech", () => {
    const runtime = createTelegramAssistantRuntime(productionEnvironment(), {
      allowSpeechUnavailable: true,
    });

    expect(runtime.speechEnabled).toBe(false);
  });

  it("rejects mock transcription in production even when speech is optional", () => {
    expect(() =>
      createTelegramAssistantRuntime(productionEnvironment({ SPEECH_PROVIDER: "mock" }), {
        allowSpeechUnavailable: true,
      }),
    ).toThrow("Mock speech is not available in production");
  });
});
