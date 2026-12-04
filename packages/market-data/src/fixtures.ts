import type {
  ProviderHealth,
  SolanaTokenMarketData,
  SolanaTokenSearchCandidate,
  TokenMarketDataProvider,
} from "@longtail/domain";
import { MarketDataError } from "./coingecko.js";

export const DEMO_TOKEN_ADDRESS = "4wBqpZM9xaSheZzJSMawUKKwhdpChKbZ5eu5ky4Vigw";

export class DemoMarketDataProvider implements TokenMarketDataProvider {
  readonly id = "demo-fixture";

  async healthCheck(): Promise<ProviderHealth> {
    return {
      provider: this.id,
      status: "healthy",
      checkedAt: new Date().toISOString(),
      detail: "Static LongTail demo fixture is ready",
    };
  }

  async searchSolanaTokens(query: string): Promise<readonly SolanaTokenSearchCandidate[]> {
    const normalized = query.trim().toLowerCase();
    const supportedQueries = [DEMO_TOKEN_ADDRESS.toLowerCase(), "tailwind demo", "tail"];
    if (!supportedQueries.includes(normalized)) return [];
    return [
      {
        address: DEMO_TOKEN_ADDRESS,
        name: "Tailwind Demo",
        symbol: "TAIL",
        imageUrl: null,
        poolAddress: "DemoPoolMeteoraUsdc001",
        poolName: "TAIL / USDC",
        dexName: "Meteora",
        priceUsd: 0.00184,
        liquidityUsd: 28_400,
      },
    ];
  }

  async getSolanaToken(address: string): Promise<SolanaTokenMarketData> {
    if (address !== DEMO_TOKEN_ADDRESS) {
      throw new MarketDataError("not_found", "No demo fixture matches that address");
    }
    const retrievedAt = new Date().toISOString();
    return {
      source: "demo-fixture",
      retrievedAt,
      network: "solana",
      token: {
        address: DEMO_TOKEN_ADDRESS,
        name: "Tailwind Demo",
        symbol: "TAIL",
        imageUrl: null,
        decimals: 6,
        coingeckoId: null,
      },
      market: {
        priceUsd: 0.00184,
        marketCapUsd: null,
        fdvUsd: 1_840_000,
        volume24hUsd: 214_600,
        liquidityUsd: 28_400,
        priceChange24hPct: -12.6,
      },
      pools: [
        {
          address: "DemoPoolMeteoraUsdc001",
          name: "TAIL / USDC",
          dexName: "Meteora",
          liquidityUsd: 28_400,
          volume24hUsd: 214_600,
          priceChange24hPct: -12.6,
          createdAt: "2026-10-21T14:30:00.000Z",
        },
      ],
    };
  }
}
