import { timingSafeEqual } from "node:crypto";
import { getDatabaseConnection, TelegramWebhookRepository } from "@terps/database";
import { parseEnvironment } from "@terps/schemas";

export const runtime = "nodejs";
export const maxDuration = 10;

function hasValidCronSecret(request: Request, expected: string | undefined): boolean {
  if (!expected || expected.length < 32) return false;
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(authorization.slice("Bearer ".length));
  const secret = Buffer.from(expected);
  return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}

export async function GET(request: Request): Promise<Response> {
  if (!hasValidCronSecret(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const environment = parseEnvironment(process.env);
    if (!environment.DATABASE_URL) {
      return Response.json({ error: "maintenance_unavailable" }, { status: 503 });
    }
    const now = new Date();
    const repository = new TelegramWebhookRepository(
      getDatabaseConnection(environment.DATABASE_URL).db,
    );
    await repository.failStaleUpdates(new Date(now.getTime() - 5 * 60_000), now);
    await repository.expireVoiceConsents(now);
    await repository.expireRequestEvents(new Date(now.getTime() - 60_000));
    await repository.expireBotSessions(now);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "maintenance_unavailable" }, { status: 503 });
  }
}
