import type {
  ProviderHealth,
  SolanaTokenMarketData,
  SolanaTokenSearchCandidate,
  TokenMarketDataProvider,
} from "@terps/domain";
import { MarketDataError } from "./coingecko.js";

type DemoTokenProfile = {
  readonly query: string;
  readonly scenario: string;
  readonly summary: string;
  readonly token: Omit<SolanaTokenMarketData, "retrievedAt">;
};

export const DEMO_TOKEN_FIXTURES = [
  {
    query: "EMBER",
    scenario: "New pool · short history",
    summary: "A young pool with modest depth and a sharp 24-hour move.",
    token: {
      source: "demo-fixture",
      network: "solana",
      token: {
        address: "DEMO-MINT-EMBER-001",
        name: "Ember",
        symbol: "EMBER",
        imageUrl: null,
        decimals: 6,
        coingeckoId: null,
      },
      market: {
        priceUsd: 0.0042,
        marketCapUsd: 2_604_000,
        fdvUsd: 4_200_000,
        volume24hUsd: 147_000,
        liquidityUsd: 68_000,
        priceChange24hPct: 18.4,
      },
      pools: [
        {
          address: "DEMO-POOL-EMBER-USDC-001",
          name: "EMBER / USDC",
          dexName: "Illustrative AMM",
          liquidityUsd: 68_000,
          volume24hUsd: 147_000,
          priceChange24hPct: 18.4,
          createdAt: "2026-12-03T12:00:00.000Z",
        },
      ],
    },
  },
  {
    query: "WISP",
    scenario: "Deeper pool · lower turnover",
    summary: "A more established sample market with deeper liquidity and a smaller move.",
    token: {
      source: "demo-fixture",
      network: "solana",
      token: {
        address: "DEMO-MINT-WISP-002",
        name: "Wisp",
        symbol: "WISP",
        imageUrl: null,
        decimals: 6,
        coingeckoId: null,
      },
      market: {
        priceUsd: 0.074,
        marketCapUsd: 24_050_000,
        fdvUsd: 74_000_000,
        volume24hUsd: 1_200_000,
        liquidityUsd: 612_000,
        priceChange24hPct: 3.4,
      },
      pools: [
        {
          address: "DEMO-POOL-WISP-SOL-002",
          name: "WISP / SOL",
          dexName: "Illustrative AMM",
          liquidityUsd: 612_000,
          volume24hUsd: 1_200_000,
          priceChange24hPct: 3.4,
          createdAt: "2026-11-15T00:00:00.000Z",
        },
      ],
    },
  },
  {
    query: "POLLEN",
    scenario: "Volume spike · thin pool",
    summary: "A deliberately stressed sample with high turnover and limited pool depth.",
    token: {
      source: "demo-fixture",
      network: "solana",
      token: {
        address: "DEMO-MINT-POLLEN-003",
        name: "Pollen",
        symbol: "POLLEN",
        imageUrl: null,
        decimals: 6,
        coingeckoId: null,
      },
      market: {
        priceUsd: 0.00091,
        marketCapUsd: 532_350,
        fdvUsd: 910_000,
        volume24hUsd: 517_000,
        liquidityUsd: 19_200,
        priceChange24hPct: 42.8,
      },
      pools: [
        {
          address: "DEMO-POOL-POLLEN-USDC-003",
          name: "POLLEN / USDC",
          dexName: "Illustrative AMM",
          liquidityUsd: 19_200,
          volume24hUsd: 517_000,
          priceChange24hPct: 42.8,
          createdAt: "2026-12-04T20:30:00.000Z",
        },
      ],
    },
  },
] as const satisfies readonly DemoTokenProfile[];

export const DEMO_TOKEN_ADDRESS = DEMO_TOKEN_FIXTURES[0].token.token.address;

export class DemoMarketDataProvider implements TokenMarketDataProvider {
  readonly id = "demo-fixture";

  async healthCheck(): Promise<ProviderHealth> {
    return {
      provider: this.id,
      status: "healthy",
      checkedAt: new Date().toISOString(),
      detail: "Static TERPS research fixtures are ready",
    };
  }

  async searchSolanaTokens(query: string): Promise<readonly SolanaTokenSearchCandidate[]> {
    const normalized = query.trim().toLowerCase();
    const profiles = DEMO_TOKEN_FIXTURES.filter(({ query: symbol, token }) =>
      [symbol, token.token.name, token.token.symbol, token.token.address].some(
        (value) => value.toLowerCase() === normalized,
      ),
    );

    return profiles.flatMap(({ token }) => {
      const pool = token.pools[0];
      if (!pool) return [];
      return [
        {
          address: token.token.address,
          name: token.token.name,
          symbol: token.token.symbol,
          imageUrl: token.token.imageUrl,
          poolAddress: pool.address,
          poolName: pool.name,
          dexName: pool.dexName,
          priceUsd: token.market.priceUsd,
          liquidityUsd: token.market.liquidityUsd,
        },
      ];
    });
  }

  async getSolanaToken(address: string): Promise<SolanaTokenMarketData> {
    const profile = DEMO_TOKEN_FIXTURES.find(({ token }) => token.token.address === address);
    if (!profile) {
      throw new MarketDataError("not_found", "No illustrative TERPS fixture matches that ID");
    }
    return { ...profile.token, retrievedAt: new Date().toISOString() };
  }
}
