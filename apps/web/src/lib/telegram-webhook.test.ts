import type { TelegramUpdateProcessor } from "@terps/telegram-assistant";
import { describe, expect, it, vi } from "vitest";
import {
  createTelegramWebhookHandler,
  isValidTelegramWebhookSecret,
  type TelegramWebhookStore,
} from "./telegram-webhook.js";

const secret = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGH";

function textUpdate(updateId: number) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      from: { id: 42, first_name: "Ada" },
      chat: { id: 42, type: "private" },
      text: "Analyze SOL",
    },
  };
}

function request(body: string, token: string | null = secret): Request {
  return new Request("https://terps.example/api/telegram/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { "x-telegram-bot-api-secret-token": token } : {}),
    },
    body,
  });
}

class MemoryInbox implements TelegramWebhookStore {
  readonly rows = new Map<
    number,
    { payload: Record<string, unknown>; status: "received" | "processing" | "completed" | "failed" }
  >();
  readonly acceptedPayloads = new Map<number, Record<string, unknown>>();
  failNextAccept = false;
  failNextClaim = false;

  async acceptUpdate(updateId: number, payload: Record<string, unknown>): Promise<boolean> {
    if (this.failNextAccept) throw new Error("database unavailable");
    if (this.rows.has(updateId)) return false;
    const canonical = structuredClone(payload);
    this.acceptedPayloads.set(updateId, canonical);
    this.rows.set(updateId, { payload: canonical, status: "received" });
    return true;
  }

  async claimUpdate(updateId: number): Promise<Record<string, unknown> | undefined> {
    if (this.failNextClaim) {
      this.failNextClaim = false;
      return undefined;
    }
    const row = this.rows.get(updateId);
    if (row?.status !== "received") return undefined;
    row.status = "processing";
    const payload = structuredClone(row.payload);
    row.payload = {};
    return payload;
  }

  async completeUpdate(updateId: number): Promise<void> {
    const row = this.rows.get(updateId);
    if (row) row.status = "completed";
  }

  async failUpdate(updateId: number): Promise<void> {
    const row = this.rows.get(updateId);
    if (row) row.status = "failed";
  }

  async failStaleUpdates(): Promise<number> {
    return 0;
  }

  async expireVoiceConsents(): Promise<number> {
    return 0;
  }
}

describe("Vercel Telegram webhook", () => {
  it("compares the Telegram secret without accepting missing or mismatched values", () => {
    expect(isValidTelegramWebhookSecret(secret, secret)).toBe(true);
    expect(isValidTelegramWebhookSecret(null, secret)).toBe(false);
    expect(isValidTelegramWebhookSecret(`${secret}x`, secret)).toBe(false);
    expect(isValidTelegramWebhookSecret(`${secret.slice(0, -1)}x`, secret)).toBe(false);
  });

  it("rejects unauthenticated, malformed, oversized and invalid updates before inbox writes", async () => {
    const store = new MemoryInbox();
    const processor = { handle: vi.fn(async () => undefined) } satisfies TelegramUpdateProcessor;
    const handler = createTelegramWebhookHandler({ secret, processor, store });

    expect((await handler(request(JSON.stringify(textUpdate(1)), null))).status).toBe(401);
    expect((await handler(request(JSON.stringify(textUpdate(1)), "wrong"))).status).toBe(401);
    expect((await handler(request("{"))).status).toBe(400);
    expect((await handler(request("{}"))).status).toBe(400);
    expect((await handler(request("x".repeat(65 * 1024)))).status).toBe(413);
    expect(store.rows.size).toBe(0);
    expect(processor.handle).not.toHaveBeenCalled();
  });

  it("returns retryable failure when the durable inbox is unavailable", async () => {
    const store = new MemoryInbox();
    store.failNextAccept = true;
    const processor = { handle: vi.fn(async () => undefined) } satisfies TelegramUpdateProcessor;
    const handler = createTelegramWebhookHandler({ secret, processor, store });

    const response = await handler(request(JSON.stringify(textUpdate(5))));
    expect(response.status).toBe(503);
    expect(processor.handle).not.toHaveBeenCalled();
  });

  it("stores only an update ID for non-private Telegram messages", async () => {
    const store = new MemoryInbox();
    const processor = { handle: vi.fn(async () => undefined) } satisfies TelegramUpdateProcessor;
    const handler = createTelegramWebhookHandler({ secret, processor, store });
    const groupUpdate = textUpdate(6);
    groupUpdate.message.chat = { id: -100_001, type: "group" };

    expect((await handler(request(JSON.stringify(groupUpdate)))).status).toBe(200);
    expect(store.acceptedPayloads.get(6)).toEqual({ update_id: 6 });
    expect(processor.handle).not.toHaveBeenCalled();
  });

  it("deduplicates completed updates and recovers an accepted update if its first claim failed", async () => {
    const store = new MemoryInbox();
    store.failNextClaim = true;
    const processor = { handle: vi.fn(async () => undefined) } satisfies TelegramUpdateProcessor;
    const handler = createTelegramWebhookHandler({ secret, processor, store });

    expect((await handler(request(JSON.stringify(textUpdate(7))))).status).toBe(200);
    expect(processor.handle).not.toHaveBeenCalled();

    const changedReplay = textUpdate(7);
    changedReplay.message.text = "Analyze PHANTOM";
    expect((await handler(request(JSON.stringify(changedReplay)))).status).toBe(200);
    expect(processor.handle).toHaveBeenCalledOnce();
    expect(processor.handle).toHaveBeenCalledWith(textUpdate(7));

    expect((await handler(request(JSON.stringify(changedReplay)))).status).toBe(200);
    expect(processor.handle).toHaveBeenCalledOnce();
    expect(store.rows.get(7)?.status).toBe("completed");
  });

  it("does not automatically replay a failed handler that may have called paid providers", async () => {
    const store = new MemoryInbox();
    const processor = {
      handle: vi.fn(async () => {
        throw new Error("provider operation may already have completed");
      }),
    } satisfies TelegramUpdateProcessor;
    const handler = createTelegramWebhookHandler({ secret, processor, store });

    const first = await handler(request(JSON.stringify(textUpdate(11))));
    const retry = await handler(request(JSON.stringify(textUpdate(11))));
    expect(first.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(processor.handle).toHaveBeenCalledOnce();
    expect(store.rows.get(11)?.status).toBe("failed");
  });

  it("allows only one concurrent Function invocation to claim an update", async () => {
    const store = new MemoryInbox();
    const processor = { handle: vi.fn(async () => undefined) } satisfies TelegramUpdateProcessor;
    const handler = createTelegramWebhookHandler({ secret, processor, store });

    const [first, second] = await Promise.all([
      handler(request(JSON.stringify(textUpdate(12)))),
      handler(request(JSON.stringify(textUpdate(12)))),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(processor.handle).toHaveBeenCalledOnce();
  });
});
