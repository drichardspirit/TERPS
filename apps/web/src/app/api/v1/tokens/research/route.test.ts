import { DEMO_TOKEN_ADDRESS } from "@longtail/market-data";
import { tokenResearchResponseSchema } from "@longtail/schemas/tokens";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route.js";

const authStubs = vi.hoisted(() => ({
  getAuthRepository: vi.fn(() => null),
  resolveAuthSession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "test-session-token" }) })),
}));

vi.mock("@/lib/auth", () => ({
  AUTH_COOKIE_NAME: "longtail_session",
  getAuthRepository: authStubs.getAuthRepository,
  resolveAuthSession: authStubs.resolveAuthSession,
}));

function researchRequest(query: unknown): Request {
  return new Request("http://localhost/api/v1/tokens/research", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
}

describe("POST /api/v1/tokens/research", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires an authenticated session before accepting research input", async () => {
    authStubs.resolveAuthSession.mockResolvedValue(null);

    const response = await POST(researchRequest("TAIL"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Authentication required" });
  });

  it("serves the fixed synthetic snapshot in local demo sessions", async () => {
    authStubs.resolveAuthSession.mockResolvedValue({
      user: { id: "local-demo", firstName: "Demo Trader", provider: "local-demo" },
      expiresAt: new Date("2026-12-11T12:00:00.000Z"),
    });

    const response = await POST(researchRequest(DEMO_TOKEN_ADDRESS));
    const payload = (await response.json()) as {
      kind: string;
      token: {
        source: string;
        token: { address: string };
        market: { marketCapUsd: number | null };
      };
      risk: {
        algorithmId: string;
        algorithmVersion: string;
        illustrativeEvidence: boolean;
        coveragePercent: number;
        metrics: readonly { key: string; status: string }[];
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload.kind).toBe("token");
    expect(payload.token.source).toBe("demo-fixture");
    expect(payload.token.token.address).toBe(DEMO_TOKEN_ADDRESS);
    expect(payload.token.market.marketCapUsd).toBeNull();
    expect(payload.risk.algorithmId).toBe("longtail-deterministic-risk");
    expect(payload.risk.algorithmVersion).toBe("1.0.0");
    expect(payload.risk.illustrativeEvidence).toBe(true);
    expect(payload.risk.coveragePercent).toBe(36);
    expect(
      payload.risk.metrics.find(({ key }) => key === "top10HolderConcentrationPct")?.status,
    ).toBe("missing");
    expect(tokenResearchResponseSchema.safeParse(payload).success).toBe(true);
  });

  it("resolves an allowlisted token link to the same explicit demo fixture", async () => {
    authStubs.resolveAuthSession.mockResolvedValue({
      user: { id: "local-demo", firstName: "Demo Trader", provider: "local-demo" },
      expiresAt: new Date("2026-12-11T12:00:00.000Z"),
    });

    const response = await POST(
      researchRequest(`https://solscan.io/token/${DEMO_TOKEN_ADDRESS}?cluster=mainnet-beta`),
    );
    const payload = (await response.json()) as {
      kind: string;
      token: { source: string; token: { address: string } };
    };

    expect(response.status).toBe(200);
    expect(payload.kind).toBe("token");
    expect(payload.token.source).toBe("demo-fixture");
    expect(payload.token.token.address).toBe(DEMO_TOKEN_ADDRESS);
  });

  it("rejects empty or oversized queries with a safe client error", async () => {
    authStubs.resolveAuthSession.mockResolvedValue({
      user: { id: "local-demo", firstName: "Demo Trader", provider: "local-demo" },
      expiresAt: new Date("2026-12-11T12:00:00.000Z"),
    });

    const response = await POST(researchRequest(" "));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Enter a Solana token address, name, or ticker.",
    });
  });
});
