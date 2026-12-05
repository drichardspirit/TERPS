import type { SolanaTokenMarketData } from "@longtail/domain";
import { describe, expect, it } from "vitest";
import { calculateRisk } from "./engine.js";
import { createRiskEvidenceFromMarketData } from "./market-evidence.js";

const evaluatedAt = "2026-12-04T12:00:00.000Z";

function marketSnapshot(overrides: Partial<SolanaTokenMarketData> = {}): SolanaTokenMarketData {
  return {
    source: "coingecko",
    retrievedAt: evaluatedAt,
    network: "solana",
    token: {
      address: "mint-address",
      name: "Example Token",
      symbol: "EXM",
      imageUrl: null,
      decimals: 6,
      coingeckoId: null,
    },
    market: {
      priceUsd: 0.42,
      marketCapUsd: null,
      fdvUsd: null,
      volume24hUsd: 60_000,
      liquidityUsd: 20_000,
      priceChange24hPct: -35,
    },
    pools: [
      {
        address: "pool-address",
        name: "EXM / SOL",
        dexName: "Raydium",
        liquidityUsd: 20_000,
        volume24hUsd: 60_000,
        priceChange24hPct: -35,
        createdAt: "2026-12-03T12:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

describe("createRiskEvidenceFromMarketData", () => {
  it("maps only present provider observations and preserves source, field, and timestamp provenance", () => {
    const evidence = createRiskEvidenceFromMarketData(marketSnapshot(), evaluatedAt);

    expect(evidence.metrics.liquidityUsd).toEqual({
      status: "observed",
      value: 20_000,
      provenance: {
        source: "coingecko",
        field: "market.liquidityUsd",
        observedAt: evaluatedAt,
        quality: "provider-reported",
      },
    });
    expect(evidence.metrics.volumeTurnoverRatio24h).toMatchObject({ status: "observed", value: 3 });
    expect(evidence.metrics.poolAgeHours).toMatchObject({ status: "observed", value: 24 });
    const poolAgeProvenance =
      evidence.metrics.poolAgeHours.status === "observed"
        ? evidence.metrics.poolAgeHours.provenance
        : null;
    expect(poolAgeProvenance?.field).toBe("pools[0].createdAt");
    expect(evidence.metrics.realizedVolatility24hPct).toMatchObject({
      status: "missing",
      reason: expect.stringContaining("price change is not a substitute"),
    });
    expect(evidence.metrics.top10HolderConcentrationPct.status).toBe("missing");
    expect(evidence.metrics.mintAuthorityActive.status).toBe("missing");
    expect(evidence.metrics.freezeAuthorityActive.status).toBe("missing");
    expect(evidence.metrics.liquidityChange24hPct.status).toBe("missing");
    const tokenAgeEvidence = evidence.metrics.tokenAgeDays;
    expect(tokenAgeEvidence.status).toBe("missing");
    if (tokenAgeEvidence.status === "missing") {
      expect(tokenAgeEvidence.reason).toContain("pool age is not a substitute");
    }
    expect(evidence.metrics.transactions24h.status).toBe("missing");
  });

  it("does not fabricate pool age if no pool timestamp is returned", () => {
    const snapshot = marketSnapshot({
      pools: [
        {
          address: "pool-address",
          name: "EXM / SOL",
          dexName: null,
          liquidityUsd: null,
          volume24hUsd: null,
          priceChange24hPct: null,
          createdAt: null,
        },
      ],
    });
    const evidence = createRiskEvidenceFromMarketData(snapshot, evaluatedAt);

    expect(evidence.metrics.poolAgeHours).toMatchObject({ status: "missing" });
  });

  it("marks future pool creation data and a zero-reserve turnover denominator as unreliable", () => {
    const snapshot = marketSnapshot({
      market: {
        priceUsd: 0.42,
        marketCapUsd: null,
        fdvUsd: null,
        volume24hUsd: 60_000,
        liquidityUsd: 0,
        priceChange24hPct: -35,
      },
      pools: [
        {
          address: "pool-address",
          name: "EXM / SOL",
          dexName: null,
          liquidityUsd: 0,
          volume24hUsd: null,
          priceChange24hPct: null,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
    });
    const evidence = createRiskEvidenceFromMarketData(snapshot, evaluatedAt);

    expect(evidence.metrics.poolAgeHours).toMatchObject({ status: "unreliable" });
    expect(evidence.metrics.volumeTurnoverRatio24h).toMatchObject({ status: "unreliable" });
    const report = calculateRisk(evidence);
    expect(report.metrics.find(({ key }) => key === "poolAgeHours")?.score).toBeNull();
  });

  it("marks static fixtures illustrative while keeping their provenance visible", () => {
    const fixture = marketSnapshot({ source: "demo-fixture" });
    const evidence = createRiskEvidenceFromMarketData(fixture, evaluatedAt);
    const report = calculateRisk(evidence);

    expect(report.illustrativeEvidence).toBe(true);
    expect(report.metrics.find(({ key }) => key === "liquidityUsd")?.provenance).toMatchObject({
      source: "demo-fixture",
      quality: "illustrative",
    });
  });
});
