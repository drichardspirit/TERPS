import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkerServer } from "./server.js";
import type { TelegramUpdateProcessor } from "./telegram-assistant.js";

const servers: ReturnType<typeof createWorkerServer>[] = [];

async function startServer(options: Parameters<typeof createWorkerServer>[0] = {}): Promise<{
  readonly server: ReturnType<typeof createWorkerServer>;
  readonly baseUrl: string;
}> {
  const server = createWorkerServer(options);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected an ephemeral TCP port");
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

describe("worker HTTP server", () => {
  it("keeps the health endpoint available and returns not-found elsewhere", async () => {
    const { baseUrl } = await startServer();
    const healthResponse = await fetch(`${baseUrl}/health`);
    expect(healthResponse.status).toBe(200);
    await expect(healthResponse.json()).resolves.toMatchObject({ service: "worker", status: "ok" });
    expect((await fetch(`${baseUrl}/unknown`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/telegram/webhook`)).status).toBe(405);
  });

  it("requires the Telegram secret header and caps webhook request bodies", async () => {
    const processor: TelegramUpdateProcessor = { handle: vi.fn(async () => undefined) };
    const secret = "a-secure-test-webhook-secret-value";
    const { baseUrl } = await startServer({ telegram: { webhookSecret: secret, processor } });
    const update = JSON.stringify({
      update_id: 3,
      message: { message_id: 1, chat: { id: 7, type: "private" } },
    });

    const unauthorized = await fetch(`${baseUrl}/telegram/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: update,
    });
    expect(unauthorized.status).toBe(401);

    const tooLarge = await fetch(`${baseUrl}/telegram/webhook`, {
      method: "POST",
      headers: { ...headers(secret) },
      body: JSON.stringify({ update_id: 3, oversize: "x".repeat(65_536) }),
    });
    expect(tooLarge.status).toBe(413);
    expect(processor.handle).not.toHaveBeenCalled();
  });

  it("validates Telegram updates before dispatching them to the processor", async () => {
    const processor: TelegramUpdateProcessor = { handle: vi.fn(async () => undefined) };
    const secret = "a-secure-test-webhook-secret-value";
    const { baseUrl } = await startServer({ telegram: { webhookSecret: secret, processor } });

    const malformed = await fetch(`${baseUrl}/telegram/webhook`, {
      method: "POST",
      headers: headers(secret),
      body: JSON.stringify({ update_id: "not-a-number" }),
    });
    expect(malformed.status).toBe(400);

    const valid = await fetch(`${baseUrl}/telegram/webhook`, {
      method: "POST",
      headers: headers(secret),
      body: JSON.stringify({
        update_id: 4,
        message: {
          message_id: 8,
          from: { id: 42, first_name: "Ada" },
          chat: { id: 42, type: "private" },
          text: "Analyze BONK",
        },
      }),
    });
    expect(valid.status).toBe(200);
    expect(processor.handle).toHaveBeenCalledOnce();
    expect(processor.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        update_id: 4,
        message: expect.objectContaining({ text: "Analyze BONK" }),
      }),
    );
  });
});

function headers(secret: string): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-telegram-bot-api-secret-token": secret,
  };
}
