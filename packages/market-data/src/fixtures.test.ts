import { describe, expect, it } from "vitest";
import { DEMO_TOKEN_ADDRESS, DemoMarketDataProvider } from "./fixtures.js";

describe("DemoMarketDataProvider", () => {
  it("returns an explicitly labeled fixed token fixture without an external provider", async () => {
    const provider = new DemoMarketDataProvider();
    const results = await provider.searchSolanaTokens("TAIL");
    const token = await provider.getSolanaToken(DEMO_TOKEN_ADDRESS);

    expect(results[0]?.address).toBe(DEMO_TOKEN_ADDRESS);
    expect(token.source).toBe("demo-fixture");
    expect(token.market.marketCapUsd).toBeNull();
    expect(token.market.liquidityUsd).toBe(28_400);
  });

  it("does not substitute synthetic data for an unrelated search or token address", async () => {
    const provider = new DemoMarketDataProvider();
    await expect(provider.searchSolanaTokens("Unknown token")).resolves.toEqual([]);
    await expect(
      provider.getSolanaToken("So11111111111111111111111111111111111111112"),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
