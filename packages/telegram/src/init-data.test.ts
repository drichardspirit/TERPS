import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { InitDataError, verifyTelegramInitData } from "./init-data.js";

const botToken = "123456:milestone-test-token";
const now = new Date("2026-12-04T12:00:00.000Z");

function signedInitData(options: { authDate?: number; user?: string } = {}): string {
  const values = new Map([
    ["auth_date", String(options.authDate ?? Math.floor(now.getTime() / 1_000))],
    ["query_id", "AAE-test-query"],
    ["user", options.user ?? JSON.stringify({ id: 42, first_name: "Ada", username: "ada" })],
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

describe("verifyTelegramInitData", () => {
  it("accepts correctly signed fresh initData and returns the verified user", () => {
    const signed = signedInitData();
    const result = verifyTelegramInitData(signed, { botToken, now });
    const reordered = verifyTelegramInitData(signed.split("&").reverse().join("&"), {
      botToken,
      now,
    });
    expect(result.user).toMatchObject({ id: 42, first_name: "Ada", username: "ada" });
    expect(result.queryId).toBe("AAE-test-query");
    expect(result.authDate).toEqual(now);
    expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    expect(reordered.payloadHash).toBe(result.payloadHash);
  });

  it("rejects expired and future-dated payloads", () => {
    const current = Math.floor(now.getTime() / 1_000);
    expect(() =>
      verifyTelegramInitData(signedInitData({ authDate: current - 901 }), { botToken, now }),
    ).toThrowError(InitDataError);
    expect(() =>
      verifyTelegramInitData(signedInitData({ authDate: current + 31 }), { botToken, now }),
    ).toThrowError(InitDataError);
  });

  it("rejects forged signatures, duplicate fields, and malformed users", () => {
    const valid = signedInitData();
    expect(() => verifyTelegramInitData(`${valid}&user=forged`, { botToken, now })).toThrowError(
      InitDataError,
    );
    expect(() =>
      verifyTelegramInitData(valid.replace("first_name", "first_name_forged"), { botToken, now }),
    ).toThrowError(InitDataError);
    expect(() =>
      verifyTelegramInitData(signedInitData({ user: JSON.stringify({ id: "42" }) }), {
        botToken,
        now,
      }),
    ).toThrowError(InitDataError);
  });
});
