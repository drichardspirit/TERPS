# Decision 0007: Deterministic risk engine boundary

Status: accepted for Milestone 3.

## Decision

The `@longtail/risk-engine` package owns a versioned pure scorer. It consumes provider-neutral normalized evidence and returns the complete score, bands, factor/metric scores, coverage, uncertainty penalty, timestamps, and provenance. It depends only on `@longtail/domain`. The token research route invokes it directly after market data is retrieved and returns the report alongside the snapshot.

The AI abstraction does not own this score. Future AI features may explain evidence and the already-computed report, but may not calculate, override, omit, or mutate its score or evidence. AI output schemas must not be accepted as the risk report. This package has no AI, database, web, or provider-adapter dependencies.

## Rationale

Scoring must remain reproducible and reviewable even when AI providers or prompts change. Metric-level provenance and explicit unavailable states prevent unsupported information from being silently invented. A fixed algorithm version lets later changes to weights or thresholds create a separately testable version instead of changing historical meaning invisibly.

## Tradeoffs

The initial CoinGecko market contract supplies only three inputs useful to the v1 score: token-side reserves, a derived volume/reserve turnover proxy, and top-pool age. The report therefore includes incomplete coverage and an uncertainty adjustment. The turnover proxy is not a wash-trading detector. Missing Solana holder and authority data cannot be inferred from market data, and the engine intentionally does not call RPC or add a provider during this milestone.

All observed metrics have a 15-minute freshness limit. Missing, stale, future-dated, invalid, and explicitly unreliable evidence does not contribute to coverage. The score formula, weights, thresholds, bands, and limitations are documented in [the risk engine specification](../risk-engine.md).
