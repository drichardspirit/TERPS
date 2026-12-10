import { z } from "zod";

export type TelegramInlineButton =
  | { readonly text: string; readonly callback_data: string }
  | { readonly text: string; readonly web_app: { readonly url: string } };

export type TelegramReplyMarkup = {
  readonly inline_keyboard: readonly (readonly TelegramInlineButton[])[];
};

export type TelegramBotApiOptions = {
  readonly token: string;
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
};

export type TelegramFile = {
  readonly filePath: string;
  readonly fileSize: number | undefined;
};

export class TelegramBotApiError extends Error {
  constructor(
    readonly code: "configuration" | "unavailable" | "invalid_response" | "file_too_large",
    message: string,
  ) {
    super(message);
    this.name = "TelegramBotApiError";
  }
}

const apiEnvelopeSchema = z.object({
  ok: z.boolean(),
  result: z.unknown().optional(),
});
const fileSchema = z.object({
  file_path: z.string().min(1),
  file_size: z.number().int().nonnegative().safe().optional(),
});
const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;

function clearChunks(chunks: Uint8Array[]): void {
  for (const chunk of chunks) chunk.fill(0);
  chunks.length = 0;
}

export class TelegramBotApiClient {
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: TelegramBotApiOptions) {
    this.fetcher = options.fetcher ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    if (!options.token.trim()) {
      throw new TelegramBotApiError("configuration", "Telegram bot token is not configured");
    }
  }

  async sendMessage(
    chatId: number,
    text: string,
    replyMarkup?: TelegramReplyMarkup,
  ): Promise<void> {
    const textLimit = 4_096;
    const body = {
      chat_id: chatId,
      text: text.length > textLimit ? `${text.slice(0, textLimit - 1)}…` : text,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      link_preview_options: { is_disabled: true },
    };
    await this.call("sendMessage", body);
  }

  async answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
    await this.call("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      ...(text ? { text: text.slice(0, 180) } : {}),
    });
  }

  async getFile(fileId: string): Promise<TelegramFile> {
    const result = await this.call("getFile", { file_id: fileId });
    const parsed = fileSchema.safeParse(result);
    if (!parsed.success) {
      throw new TelegramBotApiError("invalid_response", "Telegram returned invalid file metadata");
    }
    return { filePath: parsed.data.file_path, fileSize: parsed.data.file_size };
  }

  async downloadFile(filePath: string): Promise<Uint8Array> {
    const segments = filePath.split("/");
    if (
      !filePath ||
      filePath.length > 1_024 ||
      !/^[A-Za-z0-9_.\-/]+$/.test(filePath) ||
      segments.some((segment) => segment === ".." || segment === ".")
    ) {
      throw new TelegramBotApiError("invalid_response", "Telegram returned an invalid file path");
    }

    let response: Response;
    try {
      response = await this.fetcher(
        `https://api.telegram.org/file/bot${this.options.token}/${filePath}`,
        { cache: "no-store", signal: AbortSignal.timeout(this.timeoutMs) },
      );
    } catch {
      throw new TelegramBotApiError("unavailable", "Telegram could not provide the voice message");
    }
    if (!response.ok || !response.body) {
      throw new TelegramBotApiError("unavailable", "Telegram could not provide the voice message");
    }
    const declaredLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_DOWNLOAD_BYTES) {
      await response.body.cancel();
      throw new TelegramBotApiError(
        "file_too_large",
        "Voice message exceeds Telegram's download limit",
      );
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > MAX_DOWNLOAD_BYTES) {
          part.value.fill(0);
          await reader.cancel();
          clearChunks(chunks);
          throw new TelegramBotApiError(
            "file_too_large",
            "Voice message exceeds Telegram's download limit",
          );
        }
        chunks.push(part.value);
      }
    } catch (error) {
      clearChunks(chunks);
      if (error instanceof TelegramBotApiError) throw error;
      throw new TelegramBotApiError("unavailable", "Telegram voice download was interrupted");
    }

    const audio = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      audio.set(chunk, offset);
      offset += chunk.byteLength;
      chunk.fill(0);
    }
    chunks.length = 0;
    return audio;
  }

  private async call(
    method: "sendMessage" | "answerCallbackQuery" | "getFile",
    body: unknown,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetcher(`https://api.telegram.org/bot${this.options.token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new TelegramBotApiError("unavailable", "Telegram Bot API could not be reached");
    }

    if (!response.ok) {
      throw new TelegramBotApiError("unavailable", "Telegram Bot API returned an error");
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new TelegramBotApiError("invalid_response", "Telegram Bot API returned invalid JSON");
    }
    const envelope = apiEnvelopeSchema.safeParse(payload);
    if (!envelope.success || !envelope.data.ok) {
      throw new TelegramBotApiError("unavailable", "Telegram Bot API rejected the request");
    }
    return envelope.data.result;
  }
}
