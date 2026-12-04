import { createHmac } from "node:crypto";
import { parseEnvironment } from "@longtail/schemas";
import { describe, expect, it, vi } from "vitest";
import {
  AUTH_SESSION_TTL_SECONDS,
  AuthPayloadReplayedError,
  type AuthSessionRepository,
  createLocalDemoToken,
  createTelegramAuthSession,
  hashSessionToken,
  resolveAuthSession,
  revokeAuthSession,
} from "./auth.js";

const now = new Date("2026-12-04T12:00:00.000Z");
const botToken = "123456:milestone-test-token";

function signedInitData(): string {
  const values = new Map([
    ["auth_date", String(Math.floor(now.getTime() / 1_000))],
    ["user", JSON.stringify({ id: 42, first_name: "Ada", username: "ada" })],
  ]);
  const dataCheckString = [...values.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  values.set("hash", hash);
  return [...values.entries()]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
}

function makeRepository(): {
  repository: AuthSessionRepository;
  createSession: ReturnType<typeof vi.fn>;
  findActiveSession: ReturnType<typeof vi.fn>;
  revokeSession: ReturnType<typeof vi.fn>;
} {
  const storedSession = {
    userId: "2348eafe-d40c-4c42-941c-51bf61003f44",
    telegramUserId: "42",
    firstName: "Ada",
    lastName: null,
    username: "ada",
    expiresAt: new Date(now.getTime() + AUTH_SESSION_TTL_SECONDS * 1_000),
  };
  const createSession = vi.fn(async () => storedSession);
  const findActiveSession = vi.fn(async () => storedSession);
  const revokeSession = vi.fn(async () => undefined);
  return {
    repository: { createSession, findActiveSession, revokeSession },
    createSession,
    findActiveSession,
    revokeSession,
  };
}

describe("auth sessions", () => {
  it("creates a random cookie token and stores only its hash with the verified identity", async () => {
    const fake = makeRepository();
    const result = await createTelegramAuthSession(
      signedInitData(),
      fake.repository,
      botToken,
      now,
    );
    const persistedInput = fake.createSession.mock.calls[0]?.[0];

    expect(result.token).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(result.token).not.toBe(persistedInput?.tokenHash);
    expect(persistedInput?.tokenHash).toBe(hashSessionToken(result.token));
    expect(persistedInput?.identity).toEqual({
      telegramUserId: "42",
      firstName: "Ada",
      lastName: null,
      username: "ada",
    });
    expect(result.session.user).toMatchObject({ firstName: "Ada", provider: "telegram" });
  });

  it("surfaces a replay rejection from the durable repository", async () => {
    const fake = makeRepository();
    const consumedPayloads = new Set<string>();
    fake.createSession.mockImplementation(async (input) => {
      if (consumedPayloads.has(input.payloadHash)) throw new AuthPayloadReplayedError();
      consumedPayloads.add(input.payloadHash);
      return {
        userId: "2348eafe-d40c-4c42-941c-51bf61003f44",
        telegramUserId: "42",
        firstName: "Ada",
        lastName: null,
        username: "ada",
        expiresAt: input.expiresAt,
      };
    });

    await createTelegramAuthSession(signedInitData(), fake.repository, botToken, now);
    await expect(
      createTelegramAuthSession(signedInitData(), fake.repository, botToken, now),
    ).rejects.toBeInstanceOf(AuthPayloadReplayedError);
  });

  it("authorizes, expires, and revokes database sessions by token hash", async () => {
    const fake = makeRepository();
    const token = "A".repeat(43);
    const session = await resolveAuthSession(token, fake.repository, now);
    expect(session?.user.provider).toBe("telegram");
    expect(fake.findActiveSession).toHaveBeenCalledWith(hashSessionToken(token), now);

    await revokeAuthSession(token, fake.repository);
    expect(fake.revokeSession).toHaveBeenCalledWith(hashSessionToken(token));

    fake.findActiveSession.mockResolvedValueOnce(null);
    await expect(resolveAuthSession(token, fake.repository, now)).resolves.toBeNull();
    await expect(resolveAuthSession(`${token}!`, fake.repository, now)).resolves.toBeNull();
  });

  it("allows only explicitly enabled local demo sessions outside production", async () => {
    const development = parseEnvironment({ NODE_ENV: "test", LOCAL_AUTH_ENABLED: "true" });
    const production = parseEnvironment({ NODE_ENV: "production", LOCAL_AUTH_ENABLED: "true" });
    const token = createLocalDemoToken(development, now);

    await expect(resolveAuthSession(token, null, now, development)).resolves.toMatchObject({
      user: { id: "local-demo", provider: "local-demo", firstName: "Demo Trader" },
    });
    await expect(resolveAuthSession(token, null, now, production)).resolves.toBeNull();
    await expect(
      resolveAuthSession(token, null, new Date(now.getTime() + 8 * 86_400_000), development),
    ).resolves.toBeNull();
    await expect(
      resolveAuthSession(`${token}tampered`, null, now, development),
    ).resolves.toBeNull();
    expect(() => createLocalDemoToken(production, now)).toThrow(
      "Local demo authentication is disabled",
    );
  });
});
