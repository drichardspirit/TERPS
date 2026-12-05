import { describe, expect, it } from "vitest";
import {
  riskReportSchema,
  tokenResearchRequestSchema,
  tokenResearchResponseSchema,
} from "./tokens.js";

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

    const unavailableMetric = (key: string, label: string, weight: number, unit: string) => ({
      key,
      label,
      weight,
      status: "missing",
      value: null,
      unit,
      score: null,
      provenance: null,
      reason: "Unavailable from current test source.",
    });
    const unavailableFactor = (key: string, label: string, weight: number) => ({
      key,
      label,
      weight,
      status: "unavailable",
      score: null,
      coveredWeight: 0,
      explanation: "No fresh evidence was available.",
    });
    const risk = {
      algorithmId: "longtail-deterministic-risk",
      algorithmVersion: "1.0.0",
      evaluatedAt: "2026-12-04T12:00:00.000Z",
      score: 70,
      band: "high",
      coveragePercent: 0,
      uncertaintyPenaltyPoints: 20,
      illustrativeEvidence: false,
      factors: [
        unavailableFactor("liquidity", "Liquidity", 20),
        unavailableFactor("holderConcentration", "Holder concentration", 15),
        unavailableFactor("tokenAuthorities", "Token authorities", 15),
        unavailableFactor("poolStability", "Pool stability", 15),
        unavailableFactor("volatility", "Volatility", 10),
        unavailableFactor("volumeQuality", "Volume quality", 10),
        unavailableFactor("tokenAge", "Token age", 5),
        unavailableFactor("activity", "Trading activity", 10),
      ],
      metrics: [
        unavailableMetric("liquidityUsd", "Token-side reserves", 20, "USD"),
        unavailableMetric("top10HolderConcentrationPct", "Top 10 holder share", 15, "%"),
        unavailableMetric("mintAuthorityActive", "Mint authority active", 8, "boolean"),
        unavailableMetric("freezeAuthorityActive", "Freeze authority active", 7, "boolean"),
        unavailableMetric("poolAgeHours", "First returned pool age", 6, "hours"),
        unavailableMetric("liquidityChange24hPct", "24h liquidity change", 9, "%"),
        unavailableMetric("realizedVolatility24hPct", "24h realized volatility", 10, "%"),
        unavailableMetric("volumeTurnoverRatio24h", "24h turnover ratio", 10, "ratio"),
        unavailableMetric("tokenAgeDays", "Token age", 5, "days"),
        unavailableMetric("transactions24h", "24h swap count", 10, "transactions"),
      ],
      disclaimer: "Deterministic evidence-based heuristic; not financial advice.",
    };

    expect(riskReportSchema.safeParse(risk).success).toBe(true);
    expect(tokenResearchResponseSchema.safeParse({ ...response, risk }).success).toBe(true);
    expect(
      tokenResearchResponseSchema.safeParse({
        ...response,
        token: { ...response.token, source: "unknown" },
      }).success,
    ).toBe(false);
    expect(tokenResearchResponseSchema.safeParse(response).success).toBe(false);
    expect(riskReportSchema.safeParse({ ...risk, score: 101 }).success).toBe(false);
    expect(riskReportSchema.safeParse({ ...risk, band: "low" }).success).toBe(false);
  });
});
