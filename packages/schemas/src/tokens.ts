import { z } from "zod";

const nullableNumberSchema = z.number().finite().nullable();
const tokenSearchCandidateSchema = z.object({
  address: z.string().min(1),
  name: z.string().min(1),
  symbol: z.string().min(1),
  imageUrl: z.string().url().nullable(),
  poolAddress: z.string().min(1),
  poolName: z.string().min(1),
  dexName: z.string().min(1).nullable(),
  priceUsd: nullableNumberSchema,
  liquidityUsd: nullableNumberSchema,
});

const poolSchema = z.object({
  address: z.string().min(1),
  name: z.string().min(1),
  dexName: z.string().min(1).nullable(),
  liquidityUsd: nullableNumberSchema,
  volume24hUsd: nullableNumberSchema,
  priceChange24hPct: nullableNumberSchema,
  createdAt: z.string().datetime().nullable(),
});

export const tokenMarketDataSchema = z.object({
  source: z.enum(["coingecko", "demo-fixture"]),
  retrievedAt: z.string().datetime(),
  network: z.literal("solana"),
  token: z.object({
    address: z.string().min(1),
    name: z.string().min(1),
    symbol: z.string().min(1),
    imageUrl: z.string().url().nullable(),
    decimals: z.number().int().min(0).nullable(),
    coingeckoId: z.string().min(1).nullable(),
  }),
  market: z.object({
    priceUsd: nullableNumberSchema,
    marketCapUsd: nullableNumberSchema,
    fdvUsd: nullableNumberSchema,
    volume24hUsd: nullableNumberSchema,
    liquidityUsd: nullableNumberSchema,
    priceChange24hPct: nullableNumberSchema,
  }),
  pools: z.array(poolSchema),
});

export const tokenResearchRequestSchema = z.object({
  query: z.string().trim().min(1).max(100),
});

export const tokenResearchResponseSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("search"),
    query: z.string(),
    source: z.enum(["coingecko", "demo-fixture"]),
    results: z.array(tokenSearchCandidateSchema),
  }),
  z.object({
    kind: z.literal("token"),
    token: tokenMarketDataSchema,
  }),
]);

export type TokenResearchRequest = z.infer<typeof tokenResearchRequestSchema>;
export type TokenResearchResponse = z.infer<typeof tokenResearchResponseSchema>;
export type TokenMarketData = z.infer<typeof tokenMarketDataSchema>;
