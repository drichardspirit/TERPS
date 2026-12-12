import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { parseEnvironment } from "@terps/schemas";
import { createTelegramAssistantRuntime } from "@terps/telegram-assistant";
import { createWorkerServer, type WorkerServerOptions } from "./server.js";

const localEnvironmentFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(localEnvironmentFile)) loadEnvFile(localEnvironmentFile);

const environment = parseEnvironment(process.env);
const port = environment.WORKER_PORT;

function telegramRuntime(): WorkerServerOptions["telegram"] {
  if (!environment.TELEGRAM_BOT_ENABLED) return undefined;
  const runtime = createTelegramAssistantRuntime(environment);
  return { webhookSecret: runtime.webhookSecret, processor: runtime.processor };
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
