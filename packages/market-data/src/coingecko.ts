import type {
  MarketDataSource,
  ProviderHealth,
  SolanaTokenMarketData,
  SolanaTokenPool,
  SolanaTokenSearchCandidate,
  TokenMarketDataProvider,
} from "@terps/domain";
import { z } from "zod";

export type CoinGeckoApiPlan = "demo" | "pro";
export type MarketDataErrorCode =
  | "configuration"
  | "not_found"
  | "rate_limited"
  | "invalid_response"
  | "unavailable";

export class MarketDataError extends Error {
  constructor(
    readonly code: MarketDataErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "MarketDataError";
  }
}

type CoinGeckoProviderOptions = {
  readonly apiKey?: string;
  readonly plan?: CoinGeckoApiPlan;
  readonly fetcher?: typeof fetch;
  readonly now?: () => Date;
  readonly timeoutMs?: number;
};

const nullableNumberLike = z.union([z.number(), z.string()]).nullable().optional();
const includedResourceSchema = z.object({
  id: z.string(),
  type: z.string(),
  attributes: z.record(z.string(), z.unknown()),
  relationships: z.unknown().optional(),
});
const tokenResponseSchema = z.object({
  data: z
    .object({
      id: z.string(),
      attributes: z.object({
        address: z.string().min(1),
        name: z.string().min(1),
        symbol: z.string().min(1),
        decimals: z.number().int().nullable().optional(),
        image_url: z.string().nullable().optional(),
        coingecko_coin_id: z.string().nullable().optional(),
        price_usd: nullableNumberLike,
        market_cap_usd: nullableNumberLike,
        fdv_usd: nullableNumberLike,
        total_reserve_in_usd: nullableNumberLike,
        volume_usd: z.object({ h24: nullableNumberLike }).optional(),
      }),
    })
    .nullable(),
  included: z.array(includedResourceSchema).optional(),
});
const searchResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.record(z.string(), z.unknown()),
      relationships: z.unknown().optional(),
    }),
  ),
  included: z.array(includedResourceSchema).optional(),
});

type IncludedResource = z.infer<typeof includedResourceSchema>;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNullableNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function relatedId(resource: IncludedResource, relationshipName: string): string | null {
  const relationships = asRecord(resource.relationships);
  const relation = asRecord(relationships?.[relationshipName]);
  const data = asRecord(relation?.data);
  return asText(data?.id);
}

function resourceName(resources: readonly IncludedResource[], id: string | null): string | null {
  if (!id) return null;
  const resource = resources.find((item) => item.id === id);
  return resource ? asText(resource.attributes.name) : null;
}

function poolFromResource(
  resource: IncludedResource,
  included: readonly IncludedResource[],
): SolanaTokenPool {
  const attributes = resource.attributes;
  const priceChange = asRecord(attributes.price_change_percentage);
  const volume = asRecord(attributes.volume_usd);
  const dexId = relatedId(resource, "dex");
  return {
    address: asText(attributes.address) ?? resource.id,
    name: asText(attributes.name) ?? "Liquidity pool",
    dexName: resourceName(included, dexId) ?? dexId,
    liquidityUsd: asNullableNumber(attributes.reserve_in_usd),
    volume24hUsd: asNullableNumber(volume?.h24),
    priceChange24hPct: asNullableNumber(priceChange?.h24),
    createdAt: parseIsoDate(attributes.pool_created_at),
  };
}

function isSolanaAddress(query: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(query);
}

export function normalizeSolanaTokenQuery(query: string): string {
  const trimmed = query.trim();
  if (isSolanaAddress(trimmed)) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return trimmed;

  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  const pathSegments = url.pathname.split("/").filter(Boolean);
  const addressMarker =
    hostname === "solscan.io" ? "token" : hostname === "geckoterminal.com" ? "tokens" : null;
  if (!addressMarker) return trimmed;

  const markerIndex = pathSegments.findIndex((segment) => segment.toLowerCase() === addressMarker);
  const address = markerIndex >= 0 ? pathSegments[markerIndex + 1] : undefined;
  return address && isSolanaAddress(address) ? address : trimmed;
}

export class CoinGeckoMarketDataProvider implements TokenMarketDataProvider {
  readonly id = "coingecko";
  private readonly apiKey: string | undefined;
  private readonly plan: CoinGeckoApiPlan;
  private readonly fetcher: typeof fetch;
  private readonly now: () => Date;
  private readonly timeoutMs: number;

  constructor(options: CoinGeckoProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.plan = options.plan ?? "demo";
    this.fetcher = options.fetcher ?? fetch;
    this.now = options.now ?? (() => new Date());
    this.timeoutMs = options.timeoutMs ?? 8_000;
  }

  async getSolReference() {
    const { solana } = z
      .object({
        solana: z.object({
          usd: z.number().positive().finite(),
          last_updated_at: z.number().int().positive(),
        }),
      })
      .parse(
        await this.request("/simple/price", {
          ids: "solana",
          vs_currencies: "usd",
          include_last_updated_at: "true",
        }),
      );
    return { price: solana.usd.toFixed(6), at: solana.last_updated_at * 1000 };
  }

  async healthCheck(): Promise<ProviderHealth> {
    if (!this.apiKey) {
      return {
        provider: this.id,
        status: "unavailable",
        checkedAt: this.now().toISOString(),
        detail: "CoinGecko API key is not configured",
      };
    }
    try {
      await this.request("/ping");
      return { provider: this.id, status: "healthy", checkedAt: this.now().toISOString() };
    } catch {
      return {
        provider: this.id,
        status: "degraded",
        checkedAt: this.now().toISOString(),
        detail: "CoinGecko API could not be reached",
      };
    }
  }

  async searchSolanaTokens(query: string): Promise<readonly SolanaTokenSearchCandidate[]> {
    if (isSolanaAddress(query)) {
      try {
        const token = await this.getSolanaToken(query);
        const pool = token.pools[0];
        return [
          {
            address: token.token.address,
            name: token.token.name,
            symbol: token.token.symbol,
            imageUrl: token.token.imageUrl,
            poolAddress: pool?.address ?? token.token.address,
            poolName: pool?.name ?? "Token market data",
            dexName: pool?.dexName ?? null,
            priceUsd: token.market.priceUsd,
            liquidityUsd: token.market.liquidityUsd,
          },
        ];
      } catch (error) {
        if (error instanceof MarketDataError && error.code === "not_found") return [];
        throw error;
      }
    }

    const payload = await this.request("/onchain/search/pools", {
      query,
      network: "solana",
      include: "base_token,quote_token,dex",
    });
    const parsed = searchResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new MarketDataError(
        "invalid_response",
        "CoinGecko returned an invalid search response",
      );
    }

    const included = parsed.data.included ?? [];
    const resourcesById = new Map(included.map((resource) => [resource.id, resource]));
    const normalizedQuery = query.trim().toLowerCase();
    const results = new Map<string, SolanaTokenSearchCandidate>();

    for (const pool of parsed.data.data) {
      const poolAddress = asText(pool.attributes.address);
      const poolName = asText(pool.attributes.name);
      if (!poolAddress || !poolName) continue;
      const dexId = relatedId(pool as IncludedResource, "dex");
      const dexName = resourceName(included, dexId) ?? dexId;
      const liquidityUsd = asNullableNumber(pool.attributes.reserve_in_usd);

      for (const [relationshipName, priceField] of [
        ["base_token", "base_token_price_usd"],
        ["quote_token", "quote_token_price_usd"],
      ] as const) {
        const tokenId = relatedId(pool as IncludedResource, relationshipName);
        const resource = tokenId ? resourcesById.get(tokenId) : undefined;
        if (resource?.type !== "token") continue;
        const address = asText(resource.attributes.address);
        const name = asText(resource.attributes.name);
        const symbol = asText(resource.attributes.symbol);
        if (!address || !name || !symbol) continue;
        const searchable = `${address} ${name} ${symbol}`.toLowerCase();
        if (!searchable.includes(normalizedQuery)) continue;

        const previous = results.get(address);
        const candidate: SolanaTokenSearchCandidate = {
          address,
          name,
          symbol,
          imageUrl: asText(resource.attributes.image_url),
          poolAddress,
          poolName,
          dexName,
          priceUsd: asNullableNumber(pool.attributes[priceField]),
          liquidityUsd,
        };
        if (!previous || (candidate.liquidityUsd ?? -1) > (previous.liquidityUsd ?? -1)) {
          results.set(address, candidate);
        }
      }
    }

    return [...results.values()]
      .sort((left, right) => (right.liquidityUsd ?? -1) - (left.liquidityUsd ?? -1))
      .slice(0, 10);
  }

  async hourlyPrices(address: string) {
    const result = await this.request(
      `/onchain/networks/solana/tokens/${encodeURIComponent(address)}/ohlcv/hour`,
      { aggregate: "1", limit: "168", currency: "usd" },
    );
    const row = z.array(z.number().finite()).length(6);
    const parsed = z
      .object({ data: z.object({ attributes: z.object({ ohlcv_list: z.array(row).max(168) }) }) })
      .safeParse(result);
    if (!parsed.success) throw new MarketDataError("invalid_response", "Invalid hourly price data");
    const hours = new Map<number, number>();
    const end = Math.floor(Date.now() / 3600000) * 3600;
    for (const [time, , , , price] of parsed.data.data.attributes.ohlcv_list) {
      if (
        time &&
        time % 3600 === 0 &&
        time >= end - 167 * 3600 &&
        time <= end &&
        price &&
        price > 0
      )
        hours.set(time, price);
    }
    return Array.from(hours, ([time, price]) => ({ time, price })).sort((a, b) => a.time - b.time);
  }

  async getSolanaToken(address: string): Promise<SolanaTokenMarketData> {
    const payload = await this.request(
      `/onchain/networks/solana/tokens/${encodeURIComponent(address)}`,
      { include: "top_pools" },
    );
    const parsed = tokenResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new MarketDataError("invalid_response", "CoinGecko returned an invalid token response");
    }
    const data = parsed.data.data;
    if (!data) throw new MarketDataError("not_found", "No Solana token data was found");

    const attributes = data.attributes;
    const included = parsed.data.included ?? [];
    const pools = included
      .filter((resource) => resource.type === "pool")
      .slice(0, 5)
      .map((resource) => poolFromResource(resource, included));
    const topPool = pools[0];

    return {
      source: "coingecko" satisfies MarketDataSource,
      retrievedAt: this.now().toISOString(),
      network: "solana",
      token: {
        address: attributes.address,
        name: attributes.name,
        symbol: attributes.symbol,
        imageUrl: attributes.image_url ?? null,
        decimals: attributes.decimals ?? null,
        coingeckoId: attributes.coingecko_coin_id ?? null,
      },
      market: {
        priceUsd: asNullableNumber(attributes.price_usd),
        marketCapUsd: asNullableNumber(attributes.market_cap_usd),
        fdvUsd: asNullableNumber(attributes.fdv_usd),
        volume24hUsd: asNullableNumber(attributes.volume_usd?.h24),
        liquidityUsd: asNullableNumber(attributes.total_reserve_in_usd),
        priceChange24hPct: topPool?.priceChange24hPct ?? null,
      },
      pools,
    };
  }

  private async request(
    path: string,
    query: Readonly<Record<string, string>> = {},
  ): Promise<unknown> {
    if (!this.apiKey) {
      throw new MarketDataError("configuration", "CoinGecko API key is not configured");
    }
    const host = this.plan === "pro" ? "pro-api.coingecko.com" : "api.coingecko.com";
    const url = new URL(`https://${host}/api/v3${path}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);

    let response: Response;
    try {
      response = await this.fetcher(url, {
        headers: {
          accept: "application/json",
          [this.plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: this.apiKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new MarketDataError("unavailable", "CoinGecko API could not be reached");
    }

    if (response.status === 404)
      throw new MarketDataError("not_found", "No matching token data was found");
    if (response.status === 429)
      throw new MarketDataError("rate_limited", "CoinGecko request limit reached");
    if (!response.ok) throw new MarketDataError("unavailable", "CoinGecko API returned an error");

    try {
      return (await response.json()) as unknown;
    } catch {
      throw new MarketDataError("invalid_response", "CoinGecko returned invalid JSON");
    }
  }
}

export function isSolanaTokenAddress(query: string): boolean {
  return isSolanaAddress(normalizeSolanaTokenQuery(query));
}
