import { parseEnvironment } from "@longtail/schemas";
import { telegramLoginRequestSchema } from "@longtail/schemas/auth";
import { InitDataError } from "@longtail/telegram";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_SESSION_TTL_SECONDS,
  AuthPayloadReplayedError,
  createTelegramAuthSession,
  getAuthRepository,
  isLocalAuthEnabled,
} from "@/lib/auth";

export const runtime = "nodejs";

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin === null || origin === new URL(request.url).origin;
}

async function readBoundedJson(
  request: Request,
): Promise<{ kind: "ok"; value: unknown } | { kind: "too-large" } | { kind: "invalid" }> {
  const reader = request.body?.getReader();
  if (!reader) return { kind: "invalid" };

  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      byteLength += part.value.byteLength;
      if (byteLength > 9_000) {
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
    return { kind: "ok", value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { kind: "invalid" };
  }
}

export async function POST(request: Request): Promise<Response> {
  const environment = parseEnvironment(process.env);
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Request rejected" }, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "JSON body required" }, { status: 415 });
  }
  const contentLengthHeader = request.headers.get("content-length");
  const contentLength = contentLengthHeader === null ? 0 : Number(contentLengthHeader);
  if (Number.isFinite(contentLength) && contentLength > 9_000)
    return NextResponse.json({ error: "Request too large" }, { status: 413 });

  const body = await readBoundedJson(request);
  if (body.kind === "too-large") {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }
  if (body.kind === "invalid") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const requestBody = telegramLoginRequestSchema.safeParse(body.value);
  if (!requestBody.success)
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  if (!environment.TELEGRAM_BOT_TOKEN || !environment.DATABASE_URL) {
    return NextResponse.json({ error: "Telegram sign-in is unavailable" }, { status: 503 });
  }

  try {
    const repository = getAuthRepository();
    if (!repository)
      return NextResponse.json({ error: "Telegram sign-in is unavailable" }, { status: 503 });
    const { token, session } = await createTelegramAuthSession(
      requestBody.data.initData,
      repository,
      environment.TELEGRAM_BOT_TOKEN,
    );
    const cookieStore = await cookies();
    cookieStore.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: environment.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: AUTH_SESSION_TTL_SECONDS,
    });
    return NextResponse.json({
      authenticated: true,
      session,
      localAuthAvailable: isLocalAuthEnabled(environment),
    });
  } catch (error) {
    if (error instanceof AuthPayloadReplayedError) {
      return NextResponse.json(
        { error: "This Telegram login payload has already been used" },
        { status: 409 },
      );
    }
    if (error instanceof InitDataError) {
      return NextResponse.json(
        { error: "Telegram authentication could not be verified" },
        { status: 401 },
      );
    }
    return NextResponse.json(
      { error: "Telegram sign-in is temporarily unavailable" },
      { status: 503 },
    );
  }
}
