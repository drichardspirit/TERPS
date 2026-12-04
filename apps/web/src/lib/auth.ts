import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  AuthPayloadReplayedError,
  AuthRepository,
  getDatabaseConnection,
  type StoredAuthSession,
} from "@longtail/database";
import { parseEnvironment } from "@longtail/schemas";
import { verifyTelegramInitData } from "@longtail/telegram";

export const AUTH_COOKIE_NAME = "longtail_session";
export const AUTH_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export type AuthUser = {
  id: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  provider: "telegram" | "local-demo";
};

export type AuthSession = { user: AuthUser; expiresAt: Date };

export type AuthSessionRepository = Pick<
  AuthRepository,
  "createSession" | "findActiveSession" | "revokeSession"
>;

const localSigningKey = randomBytes(32);

export function isLocalAuthEnabled(environment = parseEnvironment(process.env)): boolean {
  return environment.LOCAL_AUTH_ENABLED && environment.NODE_ENV !== "production";
}

export function getAuthRepository(): AuthRepository | null {
  const environment = parseEnvironment(process.env);
  if (!environment.DATABASE_URL) return null;
  return new AuthRepository(getDatabaseConnection(environment.DATABASE_URL).db);
}

function toAuthSession(session: StoredAuthSession): AuthSession {
  return {
    user: {
      id: session.userId,
      firstName: session.firstName,
      lastName: session.lastName,
      username: session.username,
      provider: "telegram",
    },
    expiresAt: session.expiresAt,
  };
}

export async function createTelegramAuthSession(
  initData: string,
  repository: AuthSessionRepository,
  botToken: string,
  now = new Date(),
): Promise<{ token: string; session: AuthSession }> {
  const verified = verifyTelegramInitData(initData, { botToken, now });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + AUTH_SESSION_TTL_SECONDS * 1_000);
  const session = await repository.createSession({
    identity: {
      telegramUserId: String(verified.user.id),
      firstName: verified.user.first_name,
      lastName: verified.user.last_name ?? null,
      username: verified.user.username ?? null,
    },
    tokenHash: hashSessionToken(token),
    payloadHash: verified.payloadHash,
    authDate: verified.authDate,
    sessionId: randomUUID(),
    userId: randomUUID(),
    now,
    expiresAt,
  });
  return { token, session: toAuthSession(session) };
}

export function createLocalDemoToken(
  environment = parseEnvironment(process.env),
  now = new Date(),
): string {
  if (!isLocalAuthEnabled(environment)) throw new Error("Local demo authentication is disabled");
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(now.getTime() / 1_000) + AUTH_SESSION_TTL_SECONDS,
      id: "local-demo",
      firstName: "Demo Trader",
      lastName: null,
      username: "demo",
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", localSigningKey).update(payload).digest("base64url");
  return `local.${payload}.${signature}`;
}

type LocalPayload = {
  exp: number;
  id: string;
  firstName: string;
  lastName: null;
  username: string;
};

function verifyLocalDemoToken(token: string, now: Date): AuthSession | null {
  if (!token.startsWith("local.")) return null;
  const [, payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;

  const expected = createHmac("sha256", localSigningKey).update(payload).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as unknown;
  } catch {
    return null;
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("exp" in parsed) ||
    typeof parsed.exp !== "number" ||
    !Number.isSafeInteger(parsed.exp) ||
    parsed.exp <= Math.floor(now.getTime() / 1_000) ||
    !("id" in parsed) ||
    parsed.id !== "local-demo" ||
    !("firstName" in parsed) ||
    parsed.firstName !== "Demo Trader" ||
    !("username" in parsed) ||
    parsed.username !== "demo"
  ) {
    return null;
  }

  const localPayload = parsed as LocalPayload;
  return {
    user: {
      id: localPayload.id,
      firstName: localPayload.firstName,
      lastName: null,
      username: localPayload.username,
      provider: "local-demo",
    },
    expiresAt: new Date(localPayload.exp * 1_000),
  };
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function resolveAuthSession(
  token: string | undefined,
  repository: AuthSessionRepository | null,
  now = new Date(),
  environment = parseEnvironment(process.env),
): Promise<AuthSession | null> {
  if (!token) return null;
  const localSession = verifyLocalDemoToken(token, now);
  if (localSession) return isLocalAuthEnabled(environment) ? localSession : null;
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token) || !repository) return null;
  const session = await repository.findActiveSession(hashSessionToken(token), now);
  return session ? toAuthSession(session) : null;
}

export async function revokeAuthSession(
  token: string | undefined,
  repository: AuthSessionRepository | null,
): Promise<void> {
  if (!token || token.startsWith("local.")) return;
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token) || !repository) return;
  await repository.revokeSession(hashSessionToken(token));
}

export { AuthPayloadReplayedError };
