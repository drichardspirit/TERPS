import { describe, expect, it } from "vitest";
import { DEMO_TOKEN_ADDRESS, DEMO_TOKEN_FIXTURES, DemoMarketDataProvider } from "./fixtures.js";

describe("DemoMarketDataProvider", () => {
  it("returns deterministic, clearly synthetic research scenarios without external providers", async () => {
    const provider = new DemoMarketDataProvider();
    const results = await provider.searchSolanaTokens("EMBER");
    const token = await provider.getSolanaToken(DEMO_TOKEN_ADDRESS);

    expect(results[0]?.address).toBe(DEMO_TOKEN_ADDRESS);
    expect(token.source).toBe("demo-fixture");
    expect(token.token.address).toMatch(/^DEMO-MINT-/);
    expect(token.market.marketCapUsd).toBe(2_604_000);
    expect(token.market.fdvUsd).toBe(4_200_000);
    expect(token.market.liquidityUsd).toBe(68_000);
    expect(token.pools[0]?.address).toMatch(/^DEMO-POOL-/);
    expect(DEMO_TOKEN_FIXTURES).toHaveLength(3);
  });

  it("resolves each preset to a distinct illustrative market", async () => {
    const provider = new DemoMarketDataProvider();

    for (const preset of DEMO_TOKEN_FIXTURES) {
      const candidates = await provider.searchSolanaTokens(preset.query);
      expect(candidates).toHaveLength(1);
      const candidate = candidates[0];
      if (!candidate) throw new Error(`Fixture query ${preset.query} returned no candidates`);
      const market = await provider.getSolanaToken(candidate.address);
      expect(market.token.symbol).toBe(preset.token.token.symbol);
      expect(market.source).toBe("demo-fixture");
      expect(market.token.address).toContain("DEMO-MINT-");
      expect(market.pools[0]?.address).toContain("DEMO-POOL-");
      expect(market.market.marketCapUsd).not.toBeNull();
      expect(market.market.fdvUsd).not.toBeNull();
      expect(market.market.marketCapUsd ?? 0).toBeLessThanOrEqual(market.market.fdvUsd ?? 0);
      expect(market.pools[0]?.liquidityUsd).toBe(market.market.liquidityUsd);
      expect(market.pools[0]?.volume24hUsd).toBe(market.market.volume24hUsd);
    }
  });

  it("keeps unknown searches isolated from fixture data", async () => {
    const provider = new DemoMarketDataProvider();
    await expect(provider.searchSolanaTokens("Unknown token")).resolves.toEqual([]);
    await expect(
      provider.getSolanaToken("So11111111111111111111111111111111111111112"),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
