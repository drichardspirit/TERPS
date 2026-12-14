import { describe, expect, it } from "vitest";
import {
  CoinGeckoMarketDataProvider,
  MarketDataError,
  normalizeSolanaTokenQuery,
} from "./coingecko.js";

const tokenAddress = "4wBqpZM9xaSheZzJSMawUKKwhdpChKbZ5eu5ky4Vigw";

function tokenPayload(): unknown {
  return {
    data: {
      id: `solana_${tokenAddress}`,
      type: "token",
      attributes: {
        address: tokenAddress,
        name: "Example Token",
        symbol: "EXM",
        decimals: 6,
        image_url: null,
        coingecko_coin_id: null,
        price_usd: "0.42",
        market_cap_usd: null,
        fdv_usd: "4200000",
        total_reserve_in_usd: "185000",
        volume_usd: { h24: "86000" },
      },
    },
    included: [
      {
        id: "solana_pooladdress",
        type: "pool",
        attributes: {
          address: "pooladdress",
          name: "EXM / SOL",
          reserve_in_usd: "150000",
          volume_usd: { h24: "60000" },
          price_change_percentage: { h24: "-3.5" },
          pool_created_at: "2026-01-02T03:04:05Z",
        },
        relationships: { dex: { data: { id: "raydium" } } },
      },
      { id: "raydium", type: "dex", attributes: { name: "Raydium" } },
    ],
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("CoinGeckoMarketDataProvider", () => {
  it.each([
    `https://solscan.io/token/${tokenAddress}?cluster=mainnet-beta`,
    `https://www.geckoterminal.com/solana/tokens/${tokenAddress}`,
  ])("extracts the mint from a supported token link: %s", (query) => {
    expect(normalizeSolanaTokenQuery(query)).toBe(tokenAddress);
  });

  it("does not extract mint-like path segments from unsupported or insecure links", () => {
    expect(normalizeSolanaTokenQuery(`http://solscan.io/token/${tokenAddress}`)).toContain(
      "http://",
    );
    expect(normalizeSolanaTokenQuery(`https://example.com/token/${tokenAddress}`)).toContain(
      "example.com",
    );
  });

  it("maps address-based token and top-pool data without filling missing market cap", async () => {
    const calls: Array<{ url: URL; init: RequestInit | undefined }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      calls.push({ url: new URL(input.toString()), init });
      return jsonResponse(tokenPayload());
    };
    const provider = new CoinGeckoMarketDataProvider({
      apiKey: "server-only-demo-key",
      fetcher,
      now: () => new Date("2026-12-04T12:00:00.000Z"),
    });

    const snapshot = await provider.getSolanaToken(tokenAddress);

    expect(calls[0]?.url.toString()).toBe(
      `https://api.coingecko.com/api/v3/onchain/networks/solana/tokens/${tokenAddress}?include=top_pools`,
    );
    expect(new Headers(calls[0]?.init?.headers).get("x-cg-demo-api-key")).toBe(
      "server-only-demo-key",
    );
    expect(snapshot).toMatchObject({
      source: "coingecko",
      retrievedAt: "2026-12-04T12:00:00.000Z",
      token: { address: tokenAddress, name: "Example Token", symbol: "EXM" },
      market: {
        priceUsd: 0.42,
        marketCapUsd: null,
        fdvUsd: 4_200_000,
        volume24hUsd: 86_000,
        liquidityUsd: 185_000,
        priceChange24hPct: -3.5,
      },
      pools: [
        {
          address: "pooladdress",
          name: "EXM / SOL",
          dexName: "Raydium",
          liquidityUsd: 150_000,
          volume24hUsd: 60_000,
          createdAt: "2026-01-02T03:04:05.000Z",
        },
      ],
    });
  });

  it("uses the Pro host and key header when the Pro plan is selected", async () => {
    const requests: Array<{ url: string; headers: Headers }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      requests.push({ url: input.toString(), headers: new Headers(init?.headers) });
      return jsonResponse({ data: [] });
    };
    const provider = new CoinGeckoMarketDataProvider({
      apiKey: "server-only-pro-key",
      plan: "pro",
      fetcher,
    });

    await provider.searchSolanaTokens("unknown");

    expect(requests[0]?.url).toContain("https://pro-api.coingecko.com/api/v3/onchain/search/pools");
    expect(requests[0]?.headers.get("x-cg-pro-api-key")).toBe("server-only-pro-key");
    expect(requests[0]?.headers.has("x-cg-demo-api-key")).toBe(false);
  });

  it("searches name and ticker results only among Solana tokens returned with pools", async () => {
    const searchPayload = {
      data: [
        {
          id: "solana_pooladdress",
          attributes: {
            address: "pooladdress",
            name: "EXM / SOL",
            base_token_price_usd: "0.42",
            reserve_in_usd: "150000",
          },
          relationships: {
            base_token: { data: { id: `solana_${tokenAddress}` } },
            quote_token: { data: { id: "solana_sol" } },
            dex: { data: { id: "raydium" } },
          },
        },
      ],
      included: [
        {
          id: `solana_${tokenAddress}`,
          type: "token",
          attributes: {
            address: tokenAddress,
            name: "Example Token",
            symbol: "EXM",
            image_url: null,
          },
        },
        {
          id: "solana_sol",
          type: "token",
          attributes: { address: "So111", name: "Solana", symbol: "SOL" },
        },
        { id: "raydium", type: "dex", attributes: { name: "Raydium" } },
      ],
    };
    let requestUrl = "";
    const fetcher: typeof fetch = async (input) => {
      requestUrl = input.toString();
      return jsonResponse(searchPayload);
    };
    const provider = new CoinGeckoMarketDataProvider({ apiKey: "secret", fetcher });

    const results = await provider.searchSolanaTokens("EXM");

    expect(new URL(requestUrl).searchParams.get("network")).toBe("solana");
    expect(results).toEqual([
      {
        address: tokenAddress,
        name: "Example Token",
        symbol: "EXM",
        imageUrl: null,
        poolAddress: "pooladdress",
        poolName: "EXM / SOL",
        dexName: "Raydium",
        priceUsd: 0.42,
        liquidityUsd: 150_000,
      },
    ]);
  });

  it.each([
    [404, "not_found"],
    [429, "rate_limited"],
    [503, "unavailable"],
  ] as const)("maps upstream HTTP %i to a safe provider error", async (status, code) => {
    const provider = new CoinGeckoMarketDataProvider({
      apiKey: "never-expose-this",
      fetcher: async () => jsonResponse({ message: "private provider response" }, status),
    });

    const error = await provider.getSolanaToken(tokenAddress).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code });
    expect(error).toBeInstanceOf(MarketDataError);
    expect((error as Error).message).not.toContain("never-expose-this");
  });

  it("rejects malformed responses and maps network failures without leaking details", async () => {
    const malformed = new CoinGeckoMarketDataProvider({
      apiKey: "secret",
      fetcher: async () => jsonResponse({ unexpected: true }),
    });
    await expect(malformed.getSolanaToken(tokenAddress)).rejects.toMatchObject({
      code: "invalid_response",
    });

    const unreachable = new CoinGeckoMarketDataProvider({
      apiKey: "secret",
      fetcher: async () => {
        throw new Error("secret-bearing network failure");
      },
    });
    const error = await unreachable.getSolanaToken(tokenAddress).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: "unavailable" });
    expect(error).toBeInstanceOf(MarketDataError);
    expect((error as Error).message).not.toContain("secret-bearing");
  });

  it("requires an API key before making an upstream request", async () => {
    let called = false;
    const provider = new CoinGeckoMarketDataProvider({
      fetcher: async () => {
        called = true;
        return jsonResponse(tokenPayload());
      },
    });

    await expect(provider.searchSolanaTokens("EXM")).rejects.toMatchObject({
      code: "configuration",
    });
    expect(called).toBe(false);
    await expect(provider.healthCheck()).resolves.toMatchObject({ status: "unavailable" });
  });

  it("keeps malformed optional market values unavailable instead of coercing them to zero", async () => {
    const payload = tokenPayload() as {
      data: { attributes: { price_usd: string } };
      included: unknown[];
    };
    payload.data.attributes.price_usd = "not-a-price";
    const provider = new CoinGeckoMarketDataProvider({
      apiKey: "secret",
      fetcher: async () => jsonResponse(payload),
    });

    const token = await provider.getSolanaToken(tokenAddress);
    expect(token.market.priceUsd).toBeNull();
  });
});

it("reads hourly USD closes in time order without filling missing hours", async () => {
  const end = Math.floor(Date.now() / 3600000) * 3600;
  const provider = new CoinGeckoMarketDataProvider({
    apiKey: "test",
    fetcher: async (url) => {
      expect(String(url)).toContain("/tokens/" + tokenAddress + "/ohlcv/hour?");
      return Response.json({
        data: {
          attributes: {
            ohlcv_list: [
              [end, 1, 4, 1, 3, 200],
              [end - 3600, 1, 5, 1, -1, 300],
              [end - 7200, 1, 3, 1, 2, 400],
            ],
          },
        },
      });
    },
  });
  expect(await provider.hourlyPrices(tokenAddress)).toEqual([
    { time: end - 7200, price: 2 },
    { time: end, price: 3 },
  ]);
});
