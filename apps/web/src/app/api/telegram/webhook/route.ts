import { getDatabaseConnection, TelegramWebhookRepository } from "@terps/database";
import { parseEnvironment } from "@terps/schemas";
import {
  createTelegramAssistantRuntime,
  type PendingVoiceConsent,
  type TelegramAssistantState,
} from "@terps/telegram-assistant";
import { createTelegramWebhookHandler, isValidTelegramWebhookSecret } from "@/lib/telegram-webhook";

export const runtime = "nodejs";
export const maxDuration = 60;

function assistantState(repository: TelegramWebhookRepository): TelegramAssistantState {
  return {
    createVoiceConsent: (consent: PendingVoiceConsent) => repository.createVoiceConsent(consent),
    findVoiceConsent: (id: string) => repository.findVoiceConsent(id),
    cancelVoiceConsent: (id, chatId, userId, now) =>
      repository.cancelVoiceConsent(id, chatId, userId, new Date(now)),
    consumeVoiceConsent: (id, chatId, userId, now) =>
      repository.consumeVoiceConsent(id, chatId, userId, new Date(now)),
    allowPaidRequest: (chatId, kind, limit, updateId, now) =>
      repository.allowPaidRequest(chatId, kind, limit, updateId, new Date(now)),
    getPreviousToken: (chatId, now) => repository.getPreviousToken(chatId, new Date(now)),
    rememberPreviousToken: (chatId, address, expiresAt) =>
      repository.rememberPreviousToken(chatId, address, new Date(expiresAt)),
  };
}

export async function POST(request: Request): Promise<Response> {
  try {
    const environment = parseEnvironment(process.env);
    if (!environment.DATABASE_URL || !environment.TELEGRAM_WEBHOOK_SECRET) {
      return Response.json({ error: "telegram_webhook_unavailable" }, { status: 503 });
    }
    if (
      !isValidTelegramWebhookSecret(
        request.headers.get("x-telegram-bot-api-secret-token"),
        environment.TELEGRAM_WEBHOOK_SECRET,
      )
    ) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const repository = new TelegramWebhookRepository(
      getDatabaseConnection(environment.DATABASE_URL).db,
    );
    const assistant = createTelegramAssistantRuntime(environment, {
      state: assistantState(repository),
      allowSpeechUnavailable: true,
    });
    return createTelegramWebhookHandler({
      secret: assistant.webhookSecret,
      processor: assistant.processor,
      store: repository,
    })(request);
  } catch {
    return Response.json({ error: "telegram_webhook_unavailable" }, { status: 503 });
  }
}
