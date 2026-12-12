import { timingSafeEqual } from "node:crypto";
import { type TelegramUpdate, telegramUpdateSchema } from "@terps/telegram";
import type { TelegramUpdateProcessor } from "@terps/telegram-assistant";

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" } as const;

export type TelegramWebhookStore = {
  acceptUpdate(updateId: number, payload: Record<string, unknown>): Promise<boolean>;
  claimUpdate(updateId: number, now?: Date): Promise<Record<string, unknown> | undefined>;
  completeUpdate(updateId: number, now?: Date): Promise<void>;
  failUpdate(updateId: number, failureCode: string, now?: Date): Promise<void>;
  failStaleUpdates(before: Date, now?: Date): Promise<number>;
  expireVoiceConsents(now?: Date): Promise<number>;
  expireRequestEvents?(before: Date): Promise<number>;
  expireBotSessions?(now?: Date): Promise<number>;
};

export type TelegramWebhookOptions = {
  readonly secret: string;
  readonly processor: TelegramUpdateProcessor;
  readonly store: TelegramWebhookStore;
  readonly now?: () => Date;
};

type BodyRead =
  | { readonly kind: "ok"; readonly value: unknown }
  | { readonly kind: "too-large" }
  | { readonly kind: "invalid" };

export function isValidTelegramWebhookSecret(supplied: string | null, expected: string): boolean {
  if (!supplied) return false;
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  return (
    suppliedBytes.byteLength === expectedBytes.byteLength &&
    timingSafeEqual(suppliedBytes, expectedBytes)
  );
}

async function readLimitedJson(request: Request): Promise<BodyRead> {
  const reader = request.body?.getReader();
  if (!reader) return { kind: "invalid" };

  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      byteLength += part.value.byteLength;
      if (byteLength > MAX_WEBHOOK_BODY_BYTES) {
        await reader.cancel();
        return { kind: "too-large" };
      }
      chunks.push(part.value);
    }
  } catch {
    return { kind: "invalid" };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      kind: "ok",
      value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown,
    };
  } catch {
    return { kind: "invalid" };
  } finally {
    bytes.fill(0);
    for (const chunk of chunks) chunk.fill(0);
  }
}

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: JSON_HEADERS });
}

function isAssistantUpdate(update: TelegramUpdate): boolean {
  if (update.message?.chat.type === "private") return true;
  const callback = update.callback_query;
  return (
    callback?.message?.chat.type === "private" &&
    (callback.data?.startsWith("voice_consent:") === true ||
      callback.data?.startsWith("voice_cancel:") === true)
  );
}

export function createTelegramWebhookHandler(options: TelegramWebhookOptions) {
  const now = options.now ?? (() => new Date());

  return async function handleTelegramWebhook(request: Request): Promise<Response> {
    if (
      !isValidTelegramWebhookSecret(
        request.headers.get("x-telegram-bot-api-secret-token"),
        options.secret,
      )
    ) {
      return json(401, { error: "unauthorized" });
    }
    if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
      return json(415, { error: "json_required" });
    }
    const contentLength = request.headers.get("content-length");
    if (
      contentLength &&
      Number.isFinite(Number(contentLength)) &&
      Number(contentLength) > MAX_WEBHOOK_BODY_BYTES
    ) {
      return json(413, { error: "payload_too_large" });
    }

    const body = await readLimitedJson(request);
    if (body.kind === "too-large") return json(413, { error: "payload_too_large" });
    if (body.kind === "invalid") return json(400, { error: "invalid_json" });
    const parsed = telegramUpdateSchema.safeParse(body.value);
    if (!parsed.success) return json(400, { error: "invalid_telegram_update" });
    const update: TelegramUpdate = parsed.data;
    const timestamp = now();
    const assistantUpdate = isAssistantUpdate(update);
    const inboxPayload = assistantUpdate ? update : { update_id: update.update_id };

    try {
      await options.store.acceptUpdate(
        update.update_id,
        inboxPayload as unknown as Record<string, unknown>,
      );
    } catch {
      return json(503, { error: "inbox_unavailable" });
    }
    // Cleanup is best-effort. It must never prevent an accepted update from being processed.
    try {
      await options.store.failStaleUpdates(new Date(timestamp.getTime() - 5 * 60_000), timestamp);
      await options.store.expireVoiceConsents(timestamp);
      await options.store.expireRequestEvents?.(new Date(timestamp.getTime() - 60_000));
      await options.store.expireBotSessions?.(timestamp);
    } catch {
      // No payload, consent, or provider data is logged.
    }

    let claimedPayload: Record<string, unknown> | undefined;
    try {
      claimedPayload = await options.store.claimUpdate(update.update_id, timestamp);
    } catch {
      return json(503, { error: "inbox_unavailable" });
    }
    if (!claimedPayload) return json(200, { ok: true, duplicate: true });
    if (!("message" in claimedPayload) && !("callback_query" in claimedPayload)) {
      try {
        await options.store.completeUpdate(update.update_id, now());
        return json(200, { ok: true });
      } catch {
        return json(503, { error: "inbox_unavailable" });
      }
    }
    const canonicalUpdate = telegramUpdateSchema.safeParse(claimedPayload);
    if (!canonicalUpdate.success) {
      try {
        await options.store.failUpdate(update.update_id, "stored_payload_invalid", now());
      } catch {
        return json(503, { error: "inbox_unavailable" });
      }
      return json(200, { ok: true, handled: false });
    }
    if (!isAssistantUpdate(canonicalUpdate.data)) {
      try {
        await options.store.completeUpdate(update.update_id, now());
        return json(200, { ok: true });
      } catch {
        return json(503, { error: "inbox_unavailable" });
      }
    }

    try {
      await options.processor.handle(canonicalUpdate.data);
      await options.store.completeUpdate(update.update_id, now());
      return json(200, { ok: true });
    } catch {
      try {
        await options.store.failUpdate(update.update_id, "handler_failed", now());
      } catch {
        return json(503, { error: "inbox_unavailable" });
      }
      // Once processing begins, acknowledge terminal failure instead of replaying a possibly-paid action.
      return json(200, { ok: true, handled: false });
    }
  };
}
