import {
  DeepgramSpeechProvider,
  GroqAnalysisProvider,
  MockAnalysisProvider,
  MockSpeechToTextProvider,
  OpenAiAnalysisProvider,
  TokenResearchAgent,
} from "@terps/intelligence";
import { CoinGeckoMarketDataProvider, DemoMarketDataProvider } from "@terps/market-data";
import type { Environment } from "@terps/schemas";
import { TelegramBotApiClient } from "@terps/telegram";
import {
  createTelegramUpdateProcessor,
  type TelegramAssistantState,
} from "./telegram-assistant.js";

export function createTelegramAssistantRuntime(
  environment: Environment,
  options: {
    readonly state?: TelegramAssistantState;
    readonly allowSpeechUnavailable?: boolean;
  } = {},
) {
  if (!environment.TELEGRAM_BOT_ENABLED) {
    throw new Error("Telegram bot is disabled");
  }
  if (!environment.TELEGRAM_BOT_TOKEN || !environment.TELEGRAM_WEBHOOK_SECRET) {
    throw new Error("Telegram bot credentials are not configured");
  }
  if (environment.AI_PROVIDER === "openai" && !environment.OPENAI_API_KEY) {
    throw new Error("OpenAI is selected but no API key is configured");
  }
  if (environment.AI_PROVIDER === "groq" && !environment.GROQ_API_KEY) {
    throw new Error("Groq is selected but no API key is configured");
  }
  if (environment.AI_PROVIDER === "mock" && environment.NODE_ENV === "production") {
    throw new Error("Mock analysis is not available in production");
  }
  if (environment.SPEECH_PROVIDER === "mock" && environment.NODE_ENV === "production") {
    throw new Error("Mock speech is not available in production");
  }
  if (
    environment.NODE_ENV === "production" &&
    !options.allowSpeechUnavailable &&
    (environment.SPEECH_PROVIDER !== "deepgram" || !environment.DEEPGRAM_API_KEY)
  ) {
    throw new Error("Production worker requires a real transcription provider");
  }
  if (environment.MARKET_DATA_PROVIDER === "coingecko" && !environment.COINGECKO_API_KEY) {
    throw new Error("CoinGecko is selected but no API key is configured");
  }
  if (
    environment.TERPS_MINI_APP_URL &&
    environment.NODE_ENV === "production" &&
    new URL(environment.TERPS_MINI_APP_URL).protocol !== "https:"
  ) {
    throw new Error("The Telegram Mini App URL must use HTTPS in production");
  }
  if (environment.NODE_ENV === "production" && !environment.TERPS_MINI_APP_URL) {
    throw new Error("The Telegram Mini App URL is required in production");
  }

  const marketData =
    environment.MARKET_DATA_PROVIDER === "demo-fixture"
      ? new DemoMarketDataProvider()
      : new CoinGeckoMarketDataProvider({
          ...(environment.COINGECKO_API_KEY ? { apiKey: environment.COINGECKO_API_KEY } : {}),
          plan: environment.COINGECKO_API_PLAN,
          timeoutMs: 7_000,
        });
  const analysis =
    environment.AI_PROVIDER === "none"
      ? undefined
      : environment.AI_PROVIDER === "mock"
        ? new MockAnalysisProvider()
        : environment.AI_PROVIDER === "groq"
          ? new GroqAnalysisProvider({
              apiKey: environment.GROQ_API_KEY as string,
              model: environment.GROQ_MODEL,
              timeoutMs: 7_000,
            })
          : new OpenAiAnalysisProvider({
              apiKey: environment.OPENAI_API_KEY as string,
              model: environment.OPENAI_MODEL,
              timeoutMs: 7_000,
            });
  const speech =
    environment.SPEECH_PROVIDER === "mock"
      ? new MockSpeechToTextProvider()
      : environment.DEEPGRAM_API_KEY
        ? new DeepgramSpeechProvider({
            apiKey: environment.DEEPGRAM_API_KEY,
            model: environment.DEEPGRAM_MODEL,
            timeoutMs: 12_000,
          })
        : undefined;
  const bot = new TelegramBotApiClient({ token: environment.TELEGRAM_BOT_TOKEN, timeoutMs: 4_000 });
  const processor = createTelegramUpdateProcessor({
    bot,
    agent: new TokenResearchAgent({ marketData, ...(analysis ? { analysis } : {}) }),
    aiEnabled: !!analysis,
    ...(speech ? { speech } : {}),
    ...(environment.TERPS_MINI_APP_URL ? { miniAppUrl: environment.TERPS_MINI_APP_URL } : {}),
    ...(options.state ? { state: options.state } : {}),
  });
  return {
    bot,
    processor,
    webhookSecret: environment.TELEGRAM_WEBHOOK_SECRET,
    speechEnabled: !!speech,
    aiEnabled: !!analysis,
  };
}
