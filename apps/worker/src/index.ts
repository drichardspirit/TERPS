import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import {
  DeepgramSpeechProvider,
  MockAnalysisProvider,
  MockSpeechToTextProvider,
  OpenAiAnalysisProvider,
  TokenResearchAgent,
} from "@terps/intelligence";
import { CoinGeckoMarketDataProvider, DemoMarketDataProvider } from "@terps/market-data";
import { parseEnvironment } from "@terps/schemas";
import { TelegramBotApiClient } from "@terps/telegram";
import { createWorkerServer, type WorkerServerOptions } from "./server.js";
import { createTelegramUpdateProcessor } from "./telegram-assistant.js";

const localEnvironmentFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(localEnvironmentFile)) loadEnvFile(localEnvironmentFile);

const environment = parseEnvironment(process.env);
const port = environment.WORKER_PORT;

function telegramRuntime(): WorkerServerOptions["telegram"] {
  if (!environment.TELEGRAM_BOT_ENABLED) return undefined;
  if (!environment.TELEGRAM_BOT_TOKEN || !environment.TELEGRAM_WEBHOOK_SECRET) {
    throw new Error("Telegram bot requires TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET");
  }
  if (environment.AI_PROVIDER === "openai" && !environment.OPENAI_API_KEY) {
    throw new Error("Telegram bot requires OPENAI_API_KEY when AI_PROVIDER=openai");
  }
  if (
    environment.AI_PROVIDER === "mock" &&
    (environment.NODE_ENV === "production" || environment.NODE_ENV === "test")
  ) {
    throw new Error("Mock AI analysis is limited to local development");
  }
  if (environment.NODE_ENV === "production" && environment.SPEECH_PROVIDER !== "deepgram") {
    throw new Error("Production Telegram voice processing requires SPEECH_PROVIDER=deepgram");
  }
  if (environment.NODE_ENV === "production" && !environment.DEEPGRAM_API_KEY) {
    throw new Error("Production Telegram voice processing requires DEEPGRAM_API_KEY");
  }
  if (environment.NODE_ENV === "production" && !environment.TERPS_MINI_APP_URL) {
    throw new Error("Production Telegram bot requires TERPS_MINI_APP_URL for research handoff");
  }
  if (environment.MARKET_DATA_PROVIDER === "coingecko" && !environment.COINGECKO_API_KEY) {
    throw new Error("Telegram bot requires COINGECKO_API_KEY or MARKET_DATA_PROVIDER=demo-fixture");
  }
  if (
    environment.TERPS_MINI_APP_URL &&
    environment.NODE_ENV === "production" &&
    new URL(environment.TERPS_MINI_APP_URL).protocol !== "https:"
  ) {
    throw new Error("TERPS_MINI_APP_URL must use HTTPS in production");
  }

  const marketData =
    environment.MARKET_DATA_PROVIDER === "demo-fixture"
      ? new DemoMarketDataProvider()
      : new CoinGeckoMarketDataProvider({
          ...(environment.COINGECKO_API_KEY ? { apiKey: environment.COINGECKO_API_KEY } : {}),
          plan: environment.COINGECKO_API_PLAN,
        });
  const analysis =
    environment.AI_PROVIDER === "mock"
      ? new MockAnalysisProvider()
      : new OpenAiAnalysisProvider({
          apiKey: environment.OPENAI_API_KEY as string,
          model: environment.OPENAI_MODEL,
        });
  const agent = new TokenResearchAgent({ marketData, analysis });
  const speech =
    environment.SPEECH_PROVIDER === "mock"
      ? new MockSpeechToTextProvider()
      : environment.DEEPGRAM_API_KEY
        ? new DeepgramSpeechProvider({
            apiKey: environment.DEEPGRAM_API_KEY,
            model: environment.DEEPGRAM_MODEL,
          })
        : undefined;
  const bot = new TelegramBotApiClient({ token: environment.TELEGRAM_BOT_TOKEN });
  const processor = createTelegramUpdateProcessor({
    bot,
    agent,
    ...(speech ? { speech } : {}),
    ...(environment.TERPS_MINI_APP_URL ? { miniAppUrl: environment.TERPS_MINI_APP_URL } : {}),
  });
  return { webhookSecret: environment.TELEGRAM_WEBHOOK_SECRET, processor };
}

const telegram = telegramRuntime();
const server = createWorkerServer(telegram ? { telegram } : {});

server.listen(port, "0.0.0.0", () => {
  console.info(
    JSON.stringify({
      event: "worker_started",
      port,
      telegram_enabled: Boolean(telegram),
      ai_provider: telegram ? environment.AI_PROVIDER : undefined,
      speech_enabled: Boolean(
        telegram &&
          (environment.SPEECH_PROVIDER === "mock" || Boolean(environment.DEEPGRAM_API_KEY)),
      ),
      speech_mode: telegram ? environment.SPEECH_PROVIDER : undefined,
      market_data_provider: telegram ? environment.MARKET_DATA_PROVIDER : undefined,
    }),
  );
});

function stop(): void {
  server.close((error?: Error) => {
    if (error) {
      console.error(JSON.stringify({ event: "worker_shutdown_error", message: error.message }));
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
