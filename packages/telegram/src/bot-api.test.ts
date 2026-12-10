import { describe, expect, it, vi } from "vitest";
import { TelegramBotApiClient, TelegramBotApiError } from "./bot-api.js";
import { telegramUpdateSchema } from "./bot-updates.js";

describe("TelegramBotApiClient", () => {
  it("retrieves file metadata and downloads bounded voice bytes from the fixed Telegram host", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/getFile")) {
        return new Response(
          JSON.stringify({ ok: true, result: { file_path: "voice/file.ogg", file_size: 3 } }),
          { status: 200 },
        );
      }
      return new Response(Uint8Array.from([1, 2, 3]), {
        status: 200,
        headers: { "content-length": "3" },
      });
    }) as typeof fetch;
    const client = new TelegramBotApiClient({ token: "test-telegram-token", fetcher });

    const file = await client.getFile("telegram-file-id");
    const bytes = await client.downloadFile(file.filePath);

    expect(file).toEqual({ filePath: "voice/file.ogg", fileSize: 3 });
    expect([...bytes]).toEqual([1, 2, 3]);
    expect(vi.mocked(fetcher).mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.telegram.org/bottest-telegram-token/getFile",
      "https://api.telegram.org/file/bottest-telegram-token/voice/file.ogg",
    ]);
  });

  it("rejects traversal paths and advertised files over Telegram's 20 MB download cap", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response("too large", {
          status: 200,
          headers: { "content-length": String(20 * 1024 * 1024 + 1) },
        }),
    ) as typeof fetch;
    const client = new TelegramBotApiClient({ token: "test-telegram-token", fetcher });

    await expect(client.downloadFile("../secret")).rejects.toBeInstanceOf(TelegramBotApiError);
    await expect(client.downloadFile("voice/large.ogg")).rejects.toMatchObject({
      code: "file_too_large",
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("zeros a streamed chunk when the actual download exceeds the cap", async () => {
    const oversizedChunk = new Uint8Array(20 * 1024 * 1024 + 1).fill(7);
    const fetcher = vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(oversizedChunk);
              controller.close();
            },
          }),
          { status: 200 },
        ),
    ) as typeof fetch;
    const client = new TelegramBotApiClient({ token: "test-telegram-token", fetcher });

    await expect(client.downloadFile("voice/large.ogg")).rejects.toMatchObject({
      code: "file_too_large",
    });
    expect(oversizedChunk.every((byte) => byte === 0)).toBe(true);
  });

  it("sends plain text without parse-mode interpretation", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body).toMatchObject({ chat_id: 7, text: "hello" });
      expect(body).not.toHaveProperty("parse_mode");
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
      });
    }) as typeof fetch;
    const client = new TelegramBotApiClient({ token: "test-telegram-token", fetcher });
    await expect(client.sendMessage(7, "hello")).resolves.toBeUndefined();
  });

  it("validates Telegram voice and callback updates while stripping unrelated fields", () => {
    const result = telegramUpdateSchema.safeParse({
      update_id: 1,
      update_type: "message",
      message: {
        message_id: 8,
        from: { id: 42, first_name: "Ada", username: "private-name" },
        chat: { id: 42, type: "private", title: "ignored" },
        voice: { file_id: "voice-id", duration: 4, mime_type: "audio/ogg" },
      },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.message?.from).toEqual({ id: 42, first_name: "Ada" });
      expect(result.data).not.toHaveProperty("update_type");
    }
    expect(
      telegramUpdateSchema.safeParse({
        update_id: 1,
        message: { chat: { id: 5, type: "private" } },
      }).success,
    ).toBe(false);
  });
});
