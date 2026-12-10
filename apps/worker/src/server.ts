import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { telegramUpdateSchema } from "@terps/telegram";
import type { TelegramUpdateProcessor } from "./telegram-assistant.js";

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" } as const;

export type WorkerServerOptions = {
  readonly telegram?: {
    readonly webhookSecret: string;
    readonly processor: TelegramUpdateProcessor;
  };
};

function matchesSecret(supplied: string | undefined, expected: string): boolean {
  if (!supplied) return false;
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  return (
    suppliedBytes.byteLength === expectedBytes.byteLength &&
    timingSafeEqual(suppliedBytes, expectedBytes)
  );
}

async function readLimitedBody(request: AsyncIterable<Uint8Array>): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let oversized = false;
  for await (const chunk of request) {
    size += chunk.byteLength;
    if (size > MAX_WEBHOOK_BODY_BYTES) {
      oversized = true;
      chunks.length = 0;
    } else if (!oversized) {
      chunks.push(chunk);
    }
  }
  if (oversized) return null;
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export function createWorkerServer(options: WorkerServerOptions = {}) {
  return createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(
        JSON.stringify({
          service: "worker",
          status: "ok",
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }

    if (request.url === "/telegram/webhook") {
      void (async () => {
        if (request.method !== "POST") {
          response.writeHead(405, { ...JSON_HEADERS, allow: "POST" });
          response.end(JSON.stringify({ error: "method_not_allowed" }));
          return;
        }
        if (!options.telegram) {
          response.writeHead(503, JSON_HEADERS);
          response.end(JSON.stringify({ error: "telegram_webhook_not_configured" }));
          return;
        }
        const header = request.headers["x-telegram-bot-api-secret-token"];
        const supplied = Array.isArray(header) ? header[0] : header;
        if (!matchesSecret(supplied, options.telegram.webhookSecret)) {
          response.writeHead(401, JSON_HEADERS);
          response.end(JSON.stringify({ error: "unauthorized" }));
          return;
        }
        const contentLength = Number(request.headers["content-length"]);
        if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BODY_BYTES) {
          request.resume();
          response.writeHead(413, JSON_HEADERS);
          response.end(JSON.stringify({ error: "payload_too_large" }));
          return;
        }
        let body: Uint8Array | null;
        try {
          body = await readLimitedBody(request);
        } catch {
          response.writeHead(400, JSON_HEADERS);
          response.end(JSON.stringify({ error: "invalid_request_body" }));
          return;
        }
        if (!body) {
          response.writeHead(413, JSON_HEADERS);
          response.end(JSON.stringify({ error: "payload_too_large" }));
          return;
        }
        let payload: unknown;
        try {
          payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)) as unknown;
        } catch {
          response.writeHead(400, JSON_HEADERS);
          response.end(JSON.stringify({ error: "invalid_json" }));
          return;
        }
        const update = telegramUpdateSchema.safeParse(payload);
        if (!update.success) {
          response.writeHead(400, JSON_HEADERS);
          response.end(JSON.stringify({ error: "invalid_telegram_update" }));
          return;
        }
        try {
          await options.telegram.processor.handle(update.data);
        } catch {
          // The processor uses in-memory update de-duplication so a Telegram retry cannot repeat an external transcription call.
          response.writeHead(200, JSON_HEADERS);
          response.end(JSON.stringify({ ok: true }));
          return;
        }
        response.writeHead(200, JSON_HEADERS);
        response.end(JSON.stringify({ ok: true }));
      })();
      return;
    }

    response.writeHead(404, JSON_HEADERS);
    response.end(JSON.stringify({ error: "not_found" }));
  });
}
