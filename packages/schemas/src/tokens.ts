import { z } from "zod";

const nullableNumberSchema = z.number().finite().nullable();
const nullableRiskScoreSchema = z.number().int().min(0).max(100).nullable();
const riskEvidenceProvenanceSchema = z.object({
  source: z.enum(["coingecko", "demo-fixture"]),
  field: z.string().min(1),
  observedAt: z.string().datetime(),
  quality: z.enum(["provider-reported", "illustrative"]),
});

const riskReportObjectSchema = z.object({
  algorithmId: z.literal("longtail-deterministic-risk"),
  algorithmVersion: z.literal("1.0.0"),
  evaluatedAt: z.string().datetime(),
  score: z.number().int().min(0).max(100),
  band: z.enum(["low", "moderate", "high", "critical"]),
  coveragePercent: z.number().int().min(0).max(100),
  uncertaintyPenaltyPoints: z.number().int().min(0).max(20),
  illustrativeEvidence: z.boolean(),
  factors: z
    .array(
      z.object({
        key: z.enum([
          "liquidity",
          "holderConcentration",
          "tokenAuthorities",
          "poolStability",
          "volatility",
          "volumeQuality",
          "tokenAge",
          "activity",
        ]),
        label: z.string().min(1),
        weight: z.number().positive(),
        status: z.enum(["scored", "partial", "unavailable"]),
        score: nullableRiskScoreSchema,
        coveredWeight: z.number().min(0),
        explanation: z.string().min(1),
      }),
    )
    .length(8),
  metrics: z
    .array(
      z.object({
        key: z.enum([
          "liquidityUsd",
          "top10HolderConcentrationPct",
          "mintAuthorityActive",
          "freezeAuthorityActive",
          "poolAgeHours",
          "liquidityChange24hPct",
          "realizedVolatility24hPct",
          "volumeTurnoverRatio24h",
          "tokenAgeDays",
          "transactions24h",
        ]),
        label: z.string().min(1),
        weight: z.number().positive(),
        status: z.enum(["scored", "missing", "stale", "unreliable"]),
        value: z.union([z.number().finite(), z.boolean()]).nullable(),
        unit: z.string().min(1),
        score: nullableRiskScoreSchema,
        provenance: riskEvidenceProvenanceSchema.nullable(),
        reason: z.string().min(1),
      }),
    )
    .length(10),
  disclaimer: z.string().min(1),
});

const factorMetricKeys = {
  liquidity: ["liquidityUsd"],
  holderConcentration: ["top10HolderConcentrationPct"],
  tokenAuthorities: ["mintAuthorityActive", "freezeAuthorityActive"],
  poolStability: ["poolAgeHours", "liquidityChange24hPct"],
  volatility: ["realizedVolatility24hPct"],
  volumeQuality: ["volumeTurnoverRatio24h"],
  tokenAge: ["tokenAgeDays"],
  activity: ["transactions24h"],
} as const;

export const riskReportSchema = riskReportObjectSchema.superRefine((report, context) => {
  const addIssue = (path: (string | number)[], message: string): void => {
    context.addIssue({ code: "custom", path, message });
  };
  const factorWeight = report.factors.reduce((sum, factor) => sum + factor.weight, 0);
  const metricWeight = report.metrics.reduce((sum, metric) => sum + metric.weight, 0);
  if (Math.abs(factorWeight - 100) > 0.000_001) {
    addIssue(["factors"], "Factor weights must total 100.");
  }
  if (Math.abs(metricWeight - 100) > 0.000_001) {
    addIssue(["metrics"], "Metric weights must total 100.");
  }

  const metricKeys = report.metrics.map((metric) => metric.key);
  const factorKeys = report.factors.map((factor) => factor.key);
  if (new Set(metricKeys).size !== metricKeys.length)
    addIssue(["metrics"], "Metric keys must be unique.");
  if (new Set(factorKeys).size !== factorKeys.length)
    addIssue(["factors"], "Factor keys must be unique.");

  for (const [index, metric] of report.metrics.entries()) {
    if (metric.status === "scored" && (metric.score === null || metric.provenance === null)) {
      addIssue(["metrics", index], "Scored metrics require both a score and provenance.");
    }
    if (metric.status !== "scored" && metric.score !== null) {
      addIssue(["metrics", index, "score"], "Unscored metrics cannot carry a metric score.");
    }
    if (metric.status === "missing" && (metric.value !== null || metric.provenance !== null)) {
      addIssue(["metrics", index], "Missing metrics cannot carry a value or provenance.");
    }
  }

  for (const [index, factor] of report.factors.entries()) {
    const keys = factorMetricKeys[factor.key];
    const relatedMetrics = report.metrics.filter((metric) =>
      (keys as readonly string[]).includes(metric.key),
    );
    const scoredMetrics = relatedMetrics.filter((metric) => metric.status === "scored");
    const expectedCoverage = scoredMetrics.reduce((sum, metric) => sum + metric.weight, 0);
    const expectedScore =
      expectedCoverage === 0
        ? null
        : Math.round(
            scoredMetrics.reduce((sum, metric) => sum + (metric.score ?? 0) * metric.weight, 0) /
              expectedCoverage,
          );
    const expectedStatus =
      expectedCoverage === 0
        ? "unavailable"
        : Math.abs(expectedCoverage - factor.weight) < 0.000_001
          ? "scored"
          : "partial";
    if (
      Math.abs(factor.coveredWeight - expectedCoverage) > 0.000_001 ||
      factor.score !== expectedScore ||
      factor.status !== expectedStatus
    ) {
      addIssue(["factors", index], "Factor output must match its metric evidence.");
    }
  }

  const coverageWeight = report.metrics.reduce(
    (sum, metric) => sum + (metric.status === "scored" ? metric.weight : 0),
    0,
  );
  const coveragePercent = Math.round(coverageWeight);
  const expectedPenalty = Math.round(20 * (1 - coverageWeight / 100));
  const observedRisk =
    coverageWeight === 0
      ? 50
      : report.metrics.reduce(
          (sum, metric) =>
            sum + (metric.status === "scored" ? (metric.score ?? 0) * metric.weight : 0),
          0,
        ) / coverageWeight;
  const base = observedRisk * (coverageWeight / 100) + 50 * (1 - coverageWeight / 100);
  const expectedScore = Math.min(100, Math.max(0, Math.round(base) + expectedPenalty));
  const expectedBand =
    expectedScore < 25
      ? "low"
      : expectedScore < 50
        ? "moderate"
        : expectedScore < 75
          ? "high"
          : "critical";
  const illustrativeEvidence = report.metrics.some(
    (metric) => metric.status === "scored" && metric.provenance?.quality === "illustrative",
  );

  if (report.coveragePercent !== coveragePercent)
    addIssue(["coveragePercent"], "Coverage must match scored metric weights.");
  if (report.uncertaintyPenaltyPoints !== expectedPenalty) {
    addIssue(["uncertaintyPenaltyPoints"], "Uncertainty penalty must match evidence coverage.");
  }
  if (report.score !== expectedScore)
    addIssue(["score"], "Score must match the deterministic risk formula.");
  if (report.band !== expectedBand)
    addIssue(["band"], "Risk band must match the score thresholds.");
  if (report.illustrativeEvidence !== illustrativeEvidence) {
    addIssue(
      ["illustrativeEvidence"],
      "Illustrative status must match scored evidence provenance.",
    );
  }
});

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
    risk: riskReportSchema,
  }),
]);

export type TokenResearchRequest = z.infer<typeof tokenResearchRequestSchema>;
export type TokenResearchResponse = z.infer<typeof tokenResearchResponseSchema>;
export type TokenMarketData = z.infer<typeof tokenMarketDataSchema>;
