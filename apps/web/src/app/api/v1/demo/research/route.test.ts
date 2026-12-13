import { tokenResearchResponseSchema } from "@terps/schemas/tokens";
import { describe, expect, it } from "vitest";
import { GET } from "./route.js";

function request(query: string | null): Request {
  const url = new URL("http://localhost/api/v1/demo/research");
  if (query !== null) url.searchParams.set("query", query);
  return new Request(url);
}

describe("GET /api/v1/demo/research", () => {
  it("serves only a labeled synthetic fixture without requiring a user session", async () => {
    const response = await GET(request("EMBER"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(tokenResearchResponseSchema.safeParse(payload).success).toBe(true);
    expect(payload).toMatchObject({ kind: "search", source: "demo-fixture" });
  });

  it("returns the deterministic risk report for a known synthetic mint", async () => {
    const response = await GET(request("DEMO-MINT-EMBER-001"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(tokenResearchResponseSchema.safeParse(payload).success).toBe(true);
    expect(payload).toMatchObject({
      kind: "token",
      token: {
        source: "demo-fixture",
        token: { address: "DEMO-MINT-EMBER-001" },
      },
      risk: { algorithmId: "longtail-deterministic-risk", illustrativeEvidence: true },
    });
  });

  it("rejects unknown live-token queries rather than falling back to live providers", async () => {
    const response = await GET(request("So11111111111111111111111111111111111111112"));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "Choose Ember, Wisp, or Pollen to explore the demo.",
    });
  });

  it("rejects missing or oversized queries", async () => {
    const missing = await GET(request(null));
    const oversized = await GET(request("x".repeat(101)));

    expect(missing.status).toBe(400);
    expect(oversized.status).toBe(400);
  });
});
