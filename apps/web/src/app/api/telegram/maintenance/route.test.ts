import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route.js";

const secret = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGH";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Telegram maintenance route authentication", () => {
  it("rejects missing, short and mismatched cron credentials before database access", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const missing = await GET(new Request("https://terps.example/api/telegram/maintenance"));
    expect(missing.status).toBe(401);

    vi.stubEnv("CRON_SECRET", "too-short");
    const short = await GET(
      new Request("https://terps.example/api/telegram/maintenance", {
        headers: { authorization: "Bearer too-short" },
      }),
    );
    expect(short.status).toBe(401);

    vi.stubEnv("CRON_SECRET", secret);
    const wrong = await GET(
      new Request("https://terps.example/api/telegram/maintenance", {
        headers: { authorization: `Bearer ${secret.slice(1)}` },
      }),
    );
    expect(wrong.status).toBe(401);
  });
});
