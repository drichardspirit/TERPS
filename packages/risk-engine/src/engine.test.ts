import { describe, expect, it } from "vitest";
import {
  calculateRisk,
  classifyRiskBand,
  RISK_ENGINE_ID,
  RISK_ENGINE_VERSION,
  RISK_MAX_EVIDENCE_AGE_MS,
  type RiskEvidence,
  type RiskEvidenceItem,
  type RiskMetricKey,
} from "./engine.js";

const evaluatedAt = "2026-12-04T12:00:00.000Z";

function observed<Value extends number | boolean>(
  value: Value,
  field: string,
  observedAt = evaluatedAt,
  quality: "provider-reported" | "illustrative" = "provider-reported",
): RiskEvidenceItem<Value> {
  return {
    status: "observed",
    value,
    provenance: { source: "coingecko", field, observedAt, quality },
  };
}

function missing<Value extends number | boolean = number>(
  reason = "Unavailable in test evidence.",
): RiskEvidenceItem<Value> {
  return { status: "missing", reason };
}

function completeEvidence(): RiskEvidence {
  return {
    evaluatedAt,
    metrics: {
      liquidityUsd: observed(50_000, "market.liquidityUsd"),
      top10HolderConcentrationPct: observed(45, "holder.top10SharePct"),
      mintAuthorityActive: observed(false, "mintAuthority.active"),
      freezeAuthorityActive: observed(true, "freezeAuthority.active"),
      poolAgeHours: observed(200, "pool.ageHours"),
      liquidityChange24hPct: observed(-15, "pool.liquidityChange24hPct"),
      realizedVolatility24hPct: observed(30, "market.realizedVolatility24hPct"),
      volumeTurnoverRatio24h: observed(3, "market.turnoverRatio24h"),
      tokenAgeDays: observed(45, "token.ageDays"),
      transactions24h: observed(150, "market.transactions24h"),
    },
  };
}

function allMissingEvidence(): RiskEvidence {
  return {
    evaluatedAt,
    metrics: {
      liquidityUsd: missing(),
      top10HolderConcentrationPct: missing(),
      mintAuthorityActive: missing<boolean>(),
      freezeAuthorityActive: missing<boolean>(),
      poolAgeHours: missing(),
      liquidityChange24hPct: missing(),
      realizedVolatility24hPct: missing(),
      volumeTurnoverRatio24h: missing(),
      tokenAgeDays: missing(),
      transactions24h: missing(),
    },
  };
}

function metric(report: ReturnType<typeof calculateRisk>, key: RiskMetricKey) {
  const result = report.metrics.find((item) => item.key === key);
  if (!result) throw new Error(`Missing risk metric: ${key}`);
  return result;
}

describe("calculateRisk", () => {
  it("produces a deterministic, versioned golden report from fully observed evidence", () => {
    const report = calculateRisk(completeEvidence());

    expect({
      algorithmId: report.algorithmId,
      algorithmVersion: report.algorithmVersion,
      score: report.score,
      band: report.band,
      coveragePercent: report.coveragePercent,
      uncertaintyPenaltyPoints: report.uncertaintyPenaltyPoints,
      factors: report.factors.map(({ key, score, status }) => ({ key, score, status })),
      metrics: report.metrics.map(({ key, score, status }) => ({ key, score, status })),
    }).toEqual({
      algorithmId: RISK_ENGINE_ID,
      algorithmVersion: RISK_ENGINE_VERSION,
      score: 53,
      band: "high",
      coveragePercent: 100,
      uncertaintyPenaltyPoints: 0,
      factors: [
        { key: "liquidity", score: 40, status: "scored" },
        { key: "holderConcentration", score: 60, status: "scored" },
        { key: "tokenAuthorities", score: 47, status: "scored" },
        { key: "poolStability", score: 60, status: "scored" },
        { key: "volatility", score: 60, status: "scored" },
        { key: "volumeQuality", score: 55, status: "scored" },
        { key: "tokenAge", score: 40, status: "scored" },
        { key: "activity", score: 60, status: "scored" },
      ],
      metrics: [
        { key: "liquidityUsd", score: 40, status: "scored" },
        { key: "top10HolderConcentrationPct", score: 60, status: "scored" },
        { key: "mintAuthorityActive", score: 0, status: "scored" },
        { key: "freezeAuthorityActive", score: 100, status: "scored" },
        { key: "poolAgeHours", score: 60, status: "scored" },
        { key: "liquidityChange24hPct", score: 60, status: "scored" },
        { key: "realizedVolatility24hPct", score: 60, status: "scored" },
        { key: "volumeTurnoverRatio24h", score: 55, status: "scored" },
        { key: "tokenAgeDays", score: 40, status: "scored" },
        { key: "transactions24h", score: 60, status: "scored" },
      ],
    });
    expect(calculateRisk(completeEvidence())).toEqual(report);
  });

  it("treats a fully missing evidence set as neutral baseline plus the documented uncertainty penalty", () => {
    const report = calculateRisk(allMissingEvidence());

    expect(report).toMatchObject({
      score: 70,
      band: "high",
      coveragePercent: 0,
      uncertaintyPenaltyPoints: 20,
      illustrativeEvidence: false,
    });
    expect(
      report.metrics.every(({ status, score }) => status === "missing" && score === null),
    ).toBe(true);
    expect(
      report.factors.every(({ status, score }) => status === "unavailable" && score === null),
    ).toBe(true);
  });

  it("applies the uncertainty adjustment with only liquidity evidence", () => {
    const evidence = allMissingEvidence();
    const report = calculateRisk({
      ...evidence,
      metrics: { ...evidence.metrics, liquidityUsd: observed(25_000, "market.liquidityUsd") },
    });

    expect(report).toMatchObject({
      score: 68,
      band: "high",
      coveragePercent: 20,
      uncertaintyPenaltyPoints: 16,
    });
  });

  it.each([
    [0, 100],
    [9_999.99, 100],
    [10_000, 80],
    [24_999.99, 80],
    [25_000, 60],
    [49_999.99, 60],
    [50_000, 40],
    [99_999.99, 40],
    [100_000, 25],
    [249_999.99, 25],
    [250_000, 10],
  ])("maps liquidity threshold %s to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, liquidityUsd: observed(value, "market.liquidityUsd") },
    });
    expect(metric(report, "liquidityUsd").score).toBe(expected);
  });

  it.each([
    [0, 15],
    [24.99, 15],
    [25, 40],
    [39.99, 40],
    [40, 60],
    [59.99, 60],
    [60, 80],
    [79.99, 80],
    [80, 100],
    [100, 100],
  ])("maps top holder share boundary %s to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: {
        ...base.metrics,
        top10HolderConcentrationPct: observed(value, "holder.top10SharePct"),
      },
    });
    expect(metric(report, "top10HolderConcentrationPct").score).toBe(expected);
  });

  it.each([
    [0, 100],
    [23.99, 100],
    [24, 80],
    [167.99, 80],
    [168, 60],
    [719.99, 60],
    [720, 40],
    [2_159.99, 40],
    [2_160, 20],
  ])("maps pool age boundary %s hours to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, poolAgeHours: observed(value, "pool.ageHours") },
    });
    expect(metric(report, "poolAgeHours").score).toBe(expected);
  });

  it.each([
    [-60, 100],
    [-50, 100],
    [-49.99, 80],
    [-25, 80],
    [-24.99, 60],
    [-10, 60],
    [-9.99, 40],
    [-5, 40],
    [-4.99, 20],
    [0, 20],
    [250, 20],
  ])("maps 24h liquidity change %s to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: {
        ...base.metrics,
        liquidityChange24hPct: observed(value, "pool.liquidityChange24hPct"),
      },
    });
    expect(metric(report, "liquidityChange24hPct").score).toBe(expected);
  });

  it.each([
    [0, 20],
    [9.99, 20],
    [10, 40],
    [24.99, 40],
    [25, 60],
    [49.99, 60],
    [50, 80],
    [99.99, 80],
    [100, 100],
  ])("maps realized volatility boundary %s to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, realizedVolatility24hPct: observed(value, "market.volatility") },
    });
    expect(metric(report, "realizedVolatility24hPct").score).toBe(expected);
  });

  it.each([
    [0, 90],
    [0.0999, 90],
    [0.1, 70],
    [0.499, 70],
    [0.5, 40],
    [1.999, 40],
    [2, 55],
    [4.999, 55],
    [5, 75],
    [9.999, 75],
    [10, 95],
  ])("maps turnover ratio boundary %s to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, volumeTurnoverRatio24h: observed(value, "market.turnover") },
    });
    expect(metric(report, "volumeTurnoverRatio24h").score).toBe(expected);
  });

  it.each([
    [0, 100],
    [0.999, 100],
    [1, 80],
    [6.999, 80],
    [7, 60],
    [29.999, 60],
    [30, 40],
    [89.999, 40],
    [90, 20],
  ])("maps token age boundary %s days to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, tokenAgeDays: observed(value, "token.ageDays") },
    });
    expect(metric(report, "tokenAgeDays").score).toBe(expected);
  });

  it.each([
    [0, 100],
    [9.999, 100],
    [10, 80],
    [49.999, 80],
    [50, 60],
    [249.999, 60],
    [250, 40],
    [999.999, 40],
    [1_000, 20],
  ])("maps 24h swap count boundary %s to risk %s", (value, expected) => {
    const base = allMissingEvidence();
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, transactions24h: observed(value, "market.transactions24h") },
    });
    expect(metric(report, "transactions24h").score).toBe(expected);
  });

  it("treats stale, future, invalid-range, and explicitly unreliable inputs as unavailable", () => {
    const base = completeEvidence();
    const staleAt = new Date(Date.parse(evaluatedAt) - RISK_MAX_EVIDENCE_AGE_MS - 1).toISOString();
    const report = calculateRisk({
      ...base,
      metrics: {
        ...base.metrics,
        liquidityUsd: observed(50_000, "market.liquidityUsd", staleAt),
        top10HolderConcentrationPct: observed(
          40,
          "holder.top10SharePct",
          "2026-12-04T12:00:01.000Z",
        ),
        mintAuthorityActive: {
          status: "unreliable",
          value: null,
          provenance: null,
          reason: "The upstream security source reported conflicting authority status.",
        },
        freezeAuthorityActive: observed(true, "freezeAuthority.active"),
      },
    });

    expect(metric(report, "liquidityUsd").status).toBe("stale");
    expect(metric(report, "top10HolderConcentrationPct").status).toBe("unreliable");
    expect(metric(report, "mintAuthorityActive").status).toBe("unreliable");
    expect(report.coveragePercent).toBe(57);
    expect(report.uncertaintyPenaltyPoints).toBe(9);
  });

  it("accepts evidence at the freshness limit and marks illustrative inputs", () => {
    const base = allMissingEvidence();
    const freshAt = new Date(Date.parse(evaluatedAt) - RISK_MAX_EVIDENCE_AGE_MS).toISOString();
    const report = calculateRisk({
      ...base,
      metrics: {
        ...base.metrics,
        liquidityUsd: observed(50_000, "market.liquidityUsd", freshAt, "illustrative"),
      },
    });

    expect(metric(report, "liquidityUsd").status).toBe("scored");
    expect(report.illustrativeEvidence).toBe(true);
    expect(report.coveragePercent).toBe(20);
  });

  it("rejects malformed evidence provenance", () => {
    const base = allMissingEvidence();
    const malformed = {
      status: "observed",
      value: 20_000,
      provenance: {
        source: "unknown-provider",
        field: "market.liquidityUsd",
        observedAt: evaluatedAt,
        quality: "unverified",
      },
    } as unknown as RiskEvidenceItem<number>;
    const report = calculateRisk({
      ...base,
      metrics: { ...base.metrics, liquidityUsd: malformed },
    });

    expect(metric(report, "liquidityUsd")).toMatchObject({
      status: "unreliable",
      score: null,
      reason: "Evidence provenance is incomplete or unsupported.",
    });
  });

  it.each([-1, 101, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects an invalid top holder share value: %s",
    (value) => {
      const base = allMissingEvidence();
      const report = calculateRisk({
        ...base,
        metrics: {
          ...base.metrics,
          top10HolderConcentrationPct: observed(value, "holder.top10SharePct"),
        },
      });
      expect(metric(report, "top10HolderConcentrationPct").status).toBe("unreliable");
      expect(metric(report, "top10HolderConcentrationPct").score).toBeNull();
    },
  );

  it("requires a valid evaluation timestamp", () => {
    expect(() => calculateRisk({ ...allMissingEvidence(), evaluatedAt: "not-a-time" })).toThrow(
      "Risk evaluation timestamp is invalid",
    );
  });

  it.each([
    [0, "low"],
    [24, "low"],
    [25, "moderate"],
    [49, "moderate"],
    [50, "high"],
    [74, "high"],
    [75, "critical"],
    [100, "critical"],
  ] as const)("assigns score boundary %i to %s", (score, band) => {
    expect(classifyRiskBand(score)).toBe(band);
  });

  it.each([-1, 101, 2.5])("rejects an invalid risk band score %s", (score) => {
    expect(() => classifyRiskBand(score)).toThrow(RangeError);
  });

  it("satisfies deterministic score, coverage, weight, and monotonicity properties across generated inputs", () => {
    let seed = 0x6c6f6e67;
    const random = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    for (let iteration = 0; iteration < 500; iteration += 1) {
      const evidence = completeEvidence();
      const baseline = calculateRisk(evidence);
      const shuffled: RiskEvidence = {
        ...evidence,
        metrics: {
          ...evidence.metrics,
          liquidityUsd: observed(Math.floor(random() * 1_000_001), "market.liquidityUsd"),
          top10HolderConcentrationPct: observed(random() * 100, "holder.top10SharePct"),
          realizedVolatility24hPct: observed(random() * 250, "market.volatility"),
        },
      };
      const report = calculateRisk(shuffled);
      const liquidityHigher: RiskEvidence = {
        ...shuffled,
        metrics: {
          ...shuffled.metrics,
          liquidityUsd: observed(1_000_001, "market.liquidityUsd"),
        },
      };
      const concentrationHigher: RiskEvidence = {
        ...shuffled,
        metrics: {
          ...shuffled.metrics,
          top10HolderConcentrationPct: observed(100, "holder.top10SharePct"),
        },
      };

      expect(report).toEqual(calculateRisk(shuffled));
      expect(report.score).toBeGreaterThanOrEqual(0);
      expect(report.score).toBeLessThanOrEqual(100);
      expect(Number.isInteger(report.score)).toBe(true);
      expect(report.coveragePercent).toBeGreaterThanOrEqual(0);
      expect(report.coveragePercent).toBeLessThanOrEqual(100);
      expect(report.factors.reduce((sum, factor) => sum + factor.weight, 0)).toBe(100);
      expect(report.metrics.reduce((sum, item) => sum + item.weight, 0)).toBe(100);
      expect(calculateRisk(liquidityHigher).score).toBeLessThanOrEqual(report.score);
      expect(calculateRisk(concentrationHigher).score).toBeGreaterThanOrEqual(report.score);
      expect(baseline.score).toBe(53);
    }
  });
});
