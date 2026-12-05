import type { SolanaTokenMarketData } from "@longtail/domain";
import type { RiskEvidence, RiskEvidenceItem, RiskEvidenceProvenance } from "./engine.js";

const UNSUPPORTED = "This signal is not present in the current market-data contract.";
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function parseTimestamp(value: string): number | null {
  if (!ISO_TIMESTAMP.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function provenance(snapshot: SolanaTokenMarketData, field: string): RiskEvidenceProvenance {
  return {
    source: snapshot.source,
    field,
    observedAt: snapshot.retrievedAt,
    quality: snapshot.source === "demo-fixture" ? "illustrative" : "provider-reported",
  };
}

function unavailable<Value extends number | boolean>(
  reason = UNSUPPORTED,
): RiskEvidenceItem<Value> {
  return { status: "missing", reason };
}

function numberEvidence(
  snapshot: SolanaTokenMarketData,
  value: number | null,
  field: string,
  description: string,
): RiskEvidenceItem<number> {
  if (value === null) return unavailable(`No ${description} was returned by the provider.`);
  return { status: "observed", value, provenance: provenance(snapshot, field) };
}

function derivedPoolAge(snapshot: SolanaTokenMarketData): RiskEvidenceItem<number> {
  const poolCreatedAt = snapshot.pools[0]?.createdAt;
  if (poolCreatedAt === null || poolCreatedAt === undefined) {
    return unavailable("The provider returned no creation timestamp for the top pool.");
  }

  const retrievedTime = parseTimestamp(snapshot.retrievedAt);
  const createdTime = parseTimestamp(poolCreatedAt);
  const source = provenance(snapshot, "pools[0].createdAt");
  if (retrievedTime === null || createdTime === null) {
    return {
      status: "unreliable",
      value: null,
      provenance: source,
      reason: "Pool creation or retrieval timestamp is invalid.",
    };
  }
  if (createdTime > retrievedTime) {
    return {
      status: "unreliable",
      value: null,
      provenance: source,
      reason: "Pool creation timestamp is later than the market snapshot.",
    };
  }
  return {
    status: "observed",
    value: (retrievedTime - createdTime) / 3_600_000,
    provenance: source,
  };
}

function turnoverRatio(snapshot: SolanaTokenMarketData): RiskEvidenceItem<number> {
  const volume = snapshot.market.volume24hUsd;
  const reserves = snapshot.market.liquidityUsd;
  if (volume === null || reserves === null) {
    return unavailable(
      "Both 24h volume and token-side reserves are required for the turnover proxy.",
    );
  }
  const source = provenance(snapshot, "market.volume24hUsd / market.liquidityUsd");
  if (!Number.isFinite(volume) || volume < 0 || !Number.isFinite(reserves) || reserves < 0) {
    return {
      status: "unreliable",
      value: null,
      provenance: source,
      reason: "Volume and reserve inputs must be finite and non-negative.",
    };
  }
  if (reserves === 0) {
    return {
      status: "unreliable",
      value: null,
      provenance: source,
      reason: "Turnover cannot be calculated from zero reserves.",
    };
  }
  const ratio = volume / reserves;
  if (!Number.isFinite(ratio)) {
    return {
      status: "unreliable",
      value: null,
      provenance: source,
      reason: "Calculated turnover ratio is not finite.",
    };
  }
  return { status: "observed", value: ratio, provenance: source };
}

export function createRiskEvidenceFromMarketData(
  snapshot: SolanaTokenMarketData,
  evaluatedAt = new Date().toISOString(),
): RiskEvidence {
  return {
    evaluatedAt,
    metrics: {
      liquidityUsd: numberEvidence(
        snapshot,
        snapshot.market.liquidityUsd,
        "market.liquidityUsd",
        "token-side reserves",
      ),
      top10HolderConcentrationPct: unavailable(
        "Top-holder concentration is not in the current market-data contract.",
      ),
      mintAuthorityActive: unavailable(
        "Mint authority status is not in the current market-data contract.",
      ),
      freezeAuthorityActive: unavailable(
        "Freeze authority status is not in the current market-data contract.",
      ),
      poolAgeHours: derivedPoolAge(snapshot),
      liquidityChange24hPct: unavailable(
        "A 24h reserve change is not in the current market-data contract.",
      ),
      realizedVolatility24hPct: unavailable(
        "Realized volatility is not in the current market-data contract; price change is not a substitute.",
      ),
      volumeTurnoverRatio24h: turnoverRatio(snapshot),
      tokenAgeDays: unavailable(
        "Token creation age is not in the current market-data contract; pool age is not a substitute.",
      ),
      transactions24h: unavailable(
        "Transaction counts are not in the current market-data contract.",
      ),
    },
  };
}
