import type { MarketDataSource } from "@longtail/domain";

export const RISK_ENGINE_ID = "longtail-deterministic-risk" as const;
export const RISK_ENGINE_VERSION = "1.0.0" as const;
export const RISK_MAX_EVIDENCE_AGE_MS = 15 * 60 * 1_000;

export const RISK_WEIGHTS = {
  liquidity: 20,
  holderConcentration: 15,
  tokenAuthorities: 15,
  poolStability: 15,
  volatility: 10,
  volumeQuality: 10,
  tokenAge: 5,
  activity: 10,
} as const;

export type RiskMetricKey =
  | "liquidityUsd"
  | "top10HolderConcentrationPct"
  | "mintAuthorityActive"
  | "freezeAuthorityActive"
  | "poolAgeHours"
  | "liquidityChange24hPct"
  | "realizedVolatility24hPct"
  | "volumeTurnoverRatio24h"
  | "tokenAgeDays"
  | "transactions24h";

export type RiskFactorKey =
  | "liquidity"
  | "holderConcentration"
  | "tokenAuthorities"
  | "poolStability"
  | "volatility"
  | "volumeQuality"
  | "tokenAge"
  | "activity";

export type RiskEvidenceProvenance = {
  readonly source: MarketDataSource;
  /** Normalized field path from the provider-neutral market-data contract. */
  readonly field: string;
  readonly observedAt: string;
  readonly quality: "provider-reported" | "illustrative";
};

export type RiskEvidenceItem<Value extends number | boolean = number | boolean> =
  | {
      readonly status: "observed";
      readonly value: Value;
      readonly provenance: RiskEvidenceProvenance;
    }
  | { readonly status: "missing"; readonly reason: string }
  | {
      readonly status: "unreliable";
      readonly reason: string;
      readonly value: Value | null;
      readonly provenance: RiskEvidenceProvenance | null;
    };

export interface RiskEvidence {
  readonly evaluatedAt: string;
  readonly metrics: {
    readonly liquidityUsd: RiskEvidenceItem<number>;
    readonly top10HolderConcentrationPct: RiskEvidenceItem<number>;
    readonly mintAuthorityActive: RiskEvidenceItem<boolean>;
    readonly freezeAuthorityActive: RiskEvidenceItem<boolean>;
    readonly poolAgeHours: RiskEvidenceItem<number>;
    readonly liquidityChange24hPct: RiskEvidenceItem<number>;
    readonly realizedVolatility24hPct: RiskEvidenceItem<number>;
    readonly volumeTurnoverRatio24h: RiskEvidenceItem<number>;
    readonly tokenAgeDays: RiskEvidenceItem<number>;
    readonly transactions24h: RiskEvidenceItem<number>;
  };
}

export type RiskBand = "low" | "moderate" | "high" | "critical";

export interface RiskMetricResult {
  readonly key: RiskMetricKey;
  readonly label: string;
  readonly weight: number;
  readonly status: "scored" | "missing" | "stale" | "unreliable";
  readonly value: number | boolean | null;
  readonly unit: string;
  readonly score: number | null;
  readonly provenance: RiskEvidenceProvenance | null;
  readonly reason: string;
}

export interface RiskFactorResult {
  readonly key: RiskFactorKey;
  readonly label: string;
  readonly weight: number;
  readonly status: "scored" | "partial" | "unavailable";
  readonly score: number | null;
  readonly coveredWeight: number;
  readonly explanation: string;
}

export interface RiskReport {
  readonly algorithmId: typeof RISK_ENGINE_ID;
  readonly algorithmVersion: typeof RISK_ENGINE_VERSION;
  readonly evaluatedAt: string;
  readonly score: number;
  readonly band: RiskBand;
  readonly coveragePercent: number;
  readonly uncertaintyPenaltyPoints: number;
  readonly illustrativeEvidence: boolean;
  readonly factors: readonly RiskFactorResult[];
  readonly metrics: readonly RiskMetricResult[];
  readonly disclaimer: string;
}

interface MetricDefinition {
  readonly key: RiskMetricKey;
  readonly factor: RiskFactorKey;
  readonly label: string;
  readonly weight: number;
  readonly unit: string;
  readonly evaluate: (value: number | boolean) => {
    readonly score: number;
    readonly explanation: string;
  };
  readonly valid: (value: number | boolean) => boolean;
}

const definitions: readonly MetricDefinition[] = [
  {
    key: "liquidityUsd",
    factor: "liquidity",
    label: "Token-side reserves",
    weight: 20,
    unit: "USD",
    valid: isNonNegativeNumber,
    evaluate: (value) => {
      const amount = value as number;
      if (amount < 10_000)
        return { score: 100, explanation: "Below $10,000 maps to 100/100 risk." };
      if (amount < 25_000)
        return { score: 80, explanation: "$10,000 to under $25,000 maps to 80/100 risk." };
      if (amount < 50_000)
        return { score: 60, explanation: "$25,000 to under $50,000 maps to 60/100 risk." };
      if (amount < 100_000)
        return { score: 40, explanation: "$50,000 to under $100,000 maps to 40/100 risk." };
      if (amount < 250_000)
        return { score: 25, explanation: "$100,000 to under $250,000 maps to 25/100 risk." };
      return { score: 10, explanation: "$250,000 or more maps to 10/100 risk." };
    },
  },
  {
    key: "top10HolderConcentrationPct",
    factor: "holderConcentration",
    label: "Top 10 holder share",
    weight: 15,
    unit: "%",
    valid: (value) => isNumberWithin(value, 0, 100),
    evaluate: (value) => {
      const share = value as number;
      if (share < 25) return { score: 15, explanation: "Below 25% maps to 15/100 risk." };
      if (share < 40) return { score: 40, explanation: "25% to under 40% maps to 40/100 risk." };
      if (share < 60) return { score: 60, explanation: "40% to under 60% maps to 60/100 risk." };
      if (share < 80) return { score: 80, explanation: "60% to under 80% maps to 80/100 risk." };
      return { score: 100, explanation: "80% or more maps to 100/100 risk." };
    },
  },
  {
    key: "mintAuthorityActive",
    factor: "tokenAuthorities",
    label: "Mint authority active",
    weight: 8,
    unit: "boolean",
    valid: isBoolean,
    evaluate: (value) =>
      value === true
        ? {
            score: 100,
            explanation:
              "An active mint authority maps to 100/100 risk; this is a flag, not an exploit finding.",
          }
        : { score: 0, explanation: "An inactive mint authority maps to 0/100 risk." },
  },
  {
    key: "freezeAuthorityActive",
    factor: "tokenAuthorities",
    label: "Freeze authority active",
    weight: 7,
    unit: "boolean",
    valid: isBoolean,
    evaluate: (value) =>
      value === true
        ? {
            score: 100,
            explanation:
              "An active freeze authority maps to 100/100 risk; this is a flag, not an exploit finding.",
          }
        : { score: 0, explanation: "An inactive freeze authority maps to 0/100 risk." },
  },
  {
    key: "poolAgeHours",
    factor: "poolStability",
    label: "First returned pool age",
    weight: 6,
    unit: "hours",
    valid: isNonNegativeNumber,
    evaluate: (value) => {
      const hours = value as number;
      if (hours < 24) return { score: 100, explanation: "Under 24 hours maps to 100/100 risk." };
      if (hours < 168)
        return { score: 80, explanation: "24 to under 168 hours maps to 80/100 risk." };
      if (hours < 720)
        return { score: 60, explanation: "168 to under 720 hours maps to 60/100 risk." };
      if (hours < 2_160)
        return { score: 40, explanation: "720 to under 2,160 hours maps to 40/100 risk." };
      return { score: 20, explanation: "2,160 hours or more maps to 20/100 risk." };
    },
  },
  {
    key: "liquidityChange24hPct",
    factor: "poolStability",
    label: "24h liquidity change",
    weight: 9,
    unit: "%",
    valid: isFiniteNumber,
    evaluate: (value) => {
      const change = value as number;
      if (change <= -50)
        return { score: 100, explanation: "A decline of 50% or more maps to 100/100 risk." };
      if (change <= -25)
        return { score: 80, explanation: "A decline above 25% and below 50% maps to 80/100 risk." };
      if (change <= -10)
        return { score: 60, explanation: "A decline above 10% through 25% maps to 60/100 risk." };
      if (change <= -5)
        return { score: 40, explanation: "A decline above 5% through 10% maps to 40/100 risk." };
      return {
        score: 20,
        explanation:
          "A decline smaller than 5% or an increase maps to 20/100 risk; gains do not prove safety.",
      };
    },
  },
  {
    key: "realizedVolatility24hPct",
    factor: "volatility",
    label: "24h realized volatility",
    weight: 10,
    unit: "%",
    valid: isNonNegativeNumber,
    evaluate: (value) => {
      const volatility = value as number;
      if (volatility < 10)
        return { score: 20, explanation: "Under 10% realized volatility maps to 20/100 risk." };
      if (volatility < 25)
        return { score: 40, explanation: "10% to under 25% maps to 40/100 risk." };
      if (volatility < 50)
        return { score: 60, explanation: "25% to under 50% maps to 60/100 risk." };
      if (volatility < 100)
        return { score: 80, explanation: "50% to under 100% maps to 80/100 risk." };
      return { score: 100, explanation: "100% or more maps to 100/100 risk." };
    },
  },
  {
    key: "volumeTurnoverRatio24h",
    factor: "volumeQuality",
    label: "24h volume / token-side reserves",
    weight: 10,
    unit: "ratio",
    valid: isNonNegativeNumber,
    evaluate: (value) => {
      const ratio = value as number;
      if (ratio < 0.1)
        return {
          score: 90,
          explanation: "Below 0.1 turnover maps to 90/100 risk for very low activity.",
        };
      if (ratio < 0.5)
        return { score: 70, explanation: "0.1 to under 0.5 turnover maps to 70/100 risk." };
      if (ratio < 2)
        return { score: 40, explanation: "0.5 to under 2 turnover maps to 40/100 risk." };
      if (ratio < 5)
        return { score: 55, explanation: "2 to under 5 turnover maps to 55/100 risk." };
      if (ratio < 10)
        return { score: 75, explanation: "5 to under 10 turnover maps to 75/100 risk." };
      return {
        score: 95,
        explanation:
          "10 or more turnover maps to 95/100 risk as an unusual-volume flag, not a wash-trading finding.",
      };
    },
  },
  {
    key: "tokenAgeDays",
    factor: "tokenAge",
    label: "Token age",
    weight: 5,
    unit: "days",
    valid: isNonNegativeNumber,
    evaluate: (value) => {
      const days = value as number;
      if (days < 1) return { score: 100, explanation: "Under 1 day maps to 100/100 risk." };
      if (days < 7) return { score: 80, explanation: "1 to under 7 days maps to 80/100 risk." };
      if (days < 30) return { score: 60, explanation: "7 to under 30 days maps to 60/100 risk." };
      if (days < 90) return { score: 40, explanation: "30 to under 90 days maps to 40/100 risk." };
      return { score: 20, explanation: "90 days or more maps to 20/100 risk." };
    },
  },
  {
    key: "transactions24h",
    factor: "activity",
    label: "24h swap count",
    weight: 10,
    unit: "transactions",
    valid: isNonNegativeNumber,
    evaluate: (value) => {
      const count = value as number;
      if (count < 10)
        return { score: 100, explanation: "Under 10 swaps maps to 100/100 risk for low activity." };
      if (count < 50)
        return { score: 80, explanation: "10 to under 50 swaps maps to 80/100 risk." };
      if (count < 250)
        return { score: 60, explanation: "50 to under 250 swaps maps to 60/100 risk." };
      if (count < 1_000)
        return { score: 40, explanation: "250 to under 1,000 swaps maps to 40/100 risk." };
      return {
        score: 20,
        explanation:
          "1,000 or more swaps maps to 20/100 risk; count alone does not establish organic demand.",
      };
    },
  },
];

const factorDefinitions: readonly {
  readonly key: RiskFactorKey;
  readonly label: string;
  readonly weight: number;
}[] = [
  { key: "liquidity", label: "Liquidity", weight: RISK_WEIGHTS.liquidity },
  {
    key: "holderConcentration",
    label: "Holder concentration",
    weight: RISK_WEIGHTS.holderConcentration,
  },
  { key: "tokenAuthorities", label: "Token authorities", weight: RISK_WEIGHTS.tokenAuthorities },
  { key: "poolStability", label: "Pool stability", weight: RISK_WEIGHTS.poolStability },
  { key: "volatility", label: "Volatility", weight: RISK_WEIGHTS.volatility },
  { key: "volumeQuality", label: "Volume quality", weight: RISK_WEIGHTS.volumeQuality },
  { key: "tokenAge", label: "Token age", weight: RISK_WEIGHTS.tokenAge },
  { key: "activity", label: "Trading activity", weight: RISK_WEIGHTS.activity },
];

function isFiniteNumber(value: number | boolean): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeNumber(value: number | boolean): boolean {
  return isFiniteNumber(value) && value >= 0;
}

function isNumberWithin(value: number | boolean, minimum: number, maximum: number): boolean {
  return isFiniteNumber(value) && value >= minimum && value <= maximum;
}

function isBoolean(value: number | boolean): value is boolean {
  return typeof value === "boolean";
}

function isIsoTimestamp(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function classifyRiskBand(score: number): RiskBand {
  if (!Number.isInteger(score) || score < 0 || score > 100) {
    throw new RangeError("Risk score must be an integer from 0 to 100");
  }
  if (score < 25) return "low";
  if (score < 50) return "moderate";
  if (score < 75) return "high";
  return "critical";
}

function hasValidProvenance(provenance: unknown): provenance is RiskEvidenceProvenance {
  if (typeof provenance !== "object" || provenance === null) return false;
  const candidate = provenance as Partial<RiskEvidenceProvenance>;
  return (
    (candidate.source === "coingecko" || candidate.source === "demo-fixture") &&
    typeof candidate.field === "string" &&
    candidate.field.trim().length > 0 &&
    typeof candidate.observedAt === "string" &&
    isIsoTimestamp(candidate.observedAt) &&
    (candidate.quality === "provider-reported" || candidate.quality === "illustrative")
  );
}

function invalidEvaluationTime(evaluatedAt: string): never {
  throw new TypeError(`Risk evaluation timestamp is invalid: ${evaluatedAt}`);
}

function makeMetricResult(
  definition: MetricDefinition,
  evidence: RiskEvidenceItem,
  evaluationTime: number,
): RiskMetricResult {
  if (evidence.status === "missing") {
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "missing",
      value: null,
      unit: definition.unit,
      score: null,
      provenance: null,
      reason: evidence.reason,
    };
  }

  if (evidence.status === "unreliable") {
    const validProvenance = evidence.provenance === null || hasValidProvenance(evidence.provenance);
    const value =
      typeof evidence.value === "number" && !Number.isFinite(evidence.value)
        ? null
        : evidence.value;
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "unreliable",
      value,
      unit: definition.unit,
      score: null,
      provenance: validProvenance ? evidence.provenance : null,
      reason: validProvenance
        ? evidence.reason
        : "Evidence is unreliable and its provenance is incomplete or unsupported.",
    };
  }

  const { value, provenance } = evidence;
  if (!definition.valid(value)) {
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "unreliable",
      value: typeof value === "number" && !Number.isFinite(value) ? null : value,
      unit: definition.unit,
      score: null,
      provenance: null,
      reason: "Value is outside the valid range for this metric.",
    };
  }

  if (!hasValidProvenance(provenance)) {
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "unreliable",
      value,
      unit: definition.unit,
      score: null,
      provenance: null,
      reason: "Evidence provenance is incomplete or unsupported.",
    };
  }

  const observedTime = Date.parse(provenance.observedAt);
  if (!Number.isFinite(observedTime)) {
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "unreliable",
      value,
      unit: definition.unit,
      score: null,
      provenance,
      reason: "Evidence timestamp is invalid.",
    };
  }
  if (observedTime > evaluationTime) {
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "unreliable",
      value,
      unit: definition.unit,
      score: null,
      provenance,
      reason: "Evidence timestamp is later than the evaluation timestamp.",
    };
  }
  if (evaluationTime - observedTime > RISK_MAX_EVIDENCE_AGE_MS) {
    return {
      key: definition.key,
      label: definition.label,
      weight: definition.weight,
      status: "stale",
      value,
      unit: definition.unit,
      score: null,
      provenance,
      reason: `Evidence is older than the ${RISK_MAX_EVIDENCE_AGE_MS / 60_000}-minute freshness limit.`,
    };
  }

  const evaluation = definition.evaluate(value);
  return {
    key: definition.key,
    label: definition.label,
    weight: definition.weight,
    status: "scored",
    value,
    unit: definition.unit,
    score: evaluation.score,
    provenance,
    reason: evaluation.explanation,
  };
}

function metricEvidence(evidence: RiskEvidence, key: RiskMetricKey): RiskEvidenceItem {
  return evidence.metrics[key];
}

export function calculateRisk(evidence: RiskEvidence): RiskReport {
  const evaluationTime = Date.parse(evidence.evaluatedAt);
  if (!isIsoTimestamp(evidence.evaluatedAt)) invalidEvaluationTime(evidence.evaluatedAt);

  const metrics = definitions.map((definition) =>
    makeMetricResult(definition, metricEvidence(evidence, definition.key), evaluationTime),
  );
  const coveredWeight = metrics.reduce(
    (sum, metric) => sum + (metric.status === "scored" ? metric.weight : 0),
    0,
  );
  const weightedObservedRisk =
    coveredWeight === 0
      ? 50
      : metrics.reduce(
          (sum, metric) =>
            sum + (metric.status === "scored" ? (metric.score ?? 0) * metric.weight : 0),
          0,
        ) / coveredWeight;
  const coverageFraction = coveredWeight / 100;
  const neutralizedBase = weightedObservedRisk * coverageFraction + 50 * (1 - coverageFraction);
  const uncertaintyPenaltyPoints = Math.round(20 * (1 - coverageFraction));
  const score = Math.min(100, Math.max(0, Math.round(neutralizedBase) + uncertaintyPenaltyPoints));
  const coveragePercent = Math.round(coverageFraction * 100);
  const factors = factorDefinitions.map((factor) => {
    const factorMetrics = metrics.filter((metric) =>
      definitions.some(
        (definition) => definition.key === metric.key && definition.factor === factor.key,
      ),
    );
    const factorCoveredWeight = factorMetrics.reduce(
      (sum, metric) => sum + (metric.status === "scored" ? metric.weight : 0),
      0,
    );
    const factorRisk =
      factorCoveredWeight === 0
        ? null
        : Math.round(
            factorMetrics.reduce(
              (sum, metric) =>
                sum + (metric.status === "scored" ? (metric.score ?? 0) * metric.weight : 0),
              0,
            ) / factorCoveredWeight,
          );
    const status =
      factorCoveredWeight === 0
        ? "unavailable"
        : factorCoveredWeight === factor.weight
          ? "scored"
          : "partial";
    const explanation =
      status === "unavailable"
        ? "No fresh, reliable evidence was available for this factor."
        : status === "partial"
          ? "Some factor evidence is unavailable, stale, or unreliable; the displayed factor score uses only scored metrics."
          : "The factor score is the weighted mean of its scored metrics.";

    return {
      key: factor.key,
      label: factor.label,
      weight: factor.weight,
      status,
      score: factorRisk,
      coveredWeight: factorCoveredWeight,
      explanation,
    } satisfies RiskFactorResult;
  });
  const illustrativeEvidence = metrics.some(
    (metric) => metric.status === "scored" && metric.provenance?.quality === "illustrative",
  );

  return {
    algorithmId: RISK_ENGINE_ID,
    algorithmVersion: RISK_ENGINE_VERSION,
    evaluatedAt: evidence.evaluatedAt,
    score,
    band: classifyRiskBand(score),
    coveragePercent,
    uncertaintyPenaltyPoints,
    illustrativeEvidence,
    factors,
    metrics,
    disclaimer: "Deterministic risk heuristic based on cited evidence; not financial advice.",
  };
}
