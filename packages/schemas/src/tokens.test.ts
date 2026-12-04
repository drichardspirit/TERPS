import { describe, expect, it } from "vitest";
import { tokenResearchRequestSchema, tokenResearchResponseSchema } from "./tokens.js";

describe("token research boundary schemas", () => {
  it("trims and bounds token search input", () => {
    expect(tokenResearchRequestSchema.parse({ query: "  BONK " })).toEqual({ query: "BONK" });
    expect(tokenResearchRequestSchema.safeParse({ query: "  " }).success).toBe(false);
    expect(tokenResearchRequestSchema.safeParse({ query: "x".repeat(101) }).success).toBe(false);
  });

  it("keeps market response values nullable and requires provenance", () => {
    const response = {
      kind: "token",
      token: {
        source: "coingecko",
        retrievedAt: "2026-12-04T12:00:00.000Z",
        network: "solana",
        token: {
          address: "mint-address",
          name: "Example",
          symbol: "EXM",
          imageUrl: null,
          decimals: 6,
          coingeckoId: null,
        },
        market: {
          priceUsd: 0.1,
          marketCapUsd: null,
          fdvUsd: 10,
          volume24hUsd: 4,
          liquidityUsd: null,
          priceChange24hPct: null,
        },
        pools: [],
      },
    };

    expect(tokenResearchResponseSchema.safeParse(response).success).toBe(true);
    expect(
      tokenResearchResponseSchema.safeParse({
        ...response,
        token: { ...response.token, source: "unknown" },
      }).success,
    ).toBe(false);
  });
});
