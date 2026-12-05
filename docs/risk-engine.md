# Deterministic risk engine v1

## Output contract

The `@longtail/risk-engine` package publishes algorithm ID `longtail-deterministic-risk`, version `1.0.0`. It is a pure TypeScript calculation package with only `@longtail/domain` as a dependency. It accepts normalized evidence with an explicit evaluation timestamp and returns a 0–100 integer score, where larger scores mean more risk, a risk band, weighted factor scores, metric-level statuses, and provenance. Identical evidence and timestamps produce identical reports.

The authenticated token research API calculates the report from the provider-neutral market snapshot. No AI provider is imported by the risk engine or involved in score creation. Future AI analysis may explain this report, but must receive it as read-only evidence; AI output contracts must not include fields that can replace the score, factors, coverage, or provenance.

## Weights

| Factor               |  Weight | Metric weights                                       |
| -------------------- | ------: | ---------------------------------------------------- |
| Liquidity            |      20 | Token-side reserves: 20                              |
| Holder concentration |      15 | Top 10 holder share: 15                              |
| Token authorities    |      15 | Mint authority active: 8; freeze authority active: 7 |
| Pool stability       |      15 | Top-pool age: 6; 24h liquidity change: 9             |
| Volatility           |      10 | 24h realized volatility: 10                          |
| Volume quality       |      10 | 24h volume / token-side reserves: 10                 |
| Token age            |       5 | Token age: 5                                         |
| Trading activity     |      10 | 24h swap count: 10                                   |
| **Total**            | **100** |                                                      |

Each metric maps to a risk subscore from 0 to 100. A factor score is the rounded weighted mean of its usable metrics. A factor is `partial` when only some of its metric weight is usable and `unavailable` when none is usable.

## Metric thresholds

Intervals are lower-inclusive and upper-exclusive unless the table says “at least.”

| Metric                           | Risk score by value                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Token-side reserves (USD)        | `<10,000: 100`; `10,000–<25,000: 80`; `25,000–<50,000: 60`; `50,000–<100,000: 40`; `100,000–<250,000: 25`; `≥250,000: 10` |
| Top 10 holder share              | `<25%: 15`; `25–<40%: 40`; `40–<60%: 60`; `60–<80%: 80`; `≥80%: 100`                                                      |
| Mint or freeze authority         | Active: `100`; inactive: `0`; each authority status is scored separately                                                  |
| Top-pool age                     | `<24h: 100`; `24–<168h: 80`; `168–<720h: 60`; `720–<2,160h: 40`; `≥2,160h: 20`                                            |
| 24h liquidity change             | `≤−50%: 100`; `(−50,−25%]: 80`; `(−25,−10%]: 60`; `(−10,−5%]: 40`; `>−5%: 20`                                             |
| 24h realized volatility          | `<10%: 20`; `10–<25%: 40`; `25–<50%: 60`; `50–<100%: 80`; `≥100%: 100`                                                    |
| 24h volume / token-side reserves | `<0.1: 90`; `0.1–<0.5: 70`; `0.5–<2: 40`; `2–<5: 55`; `5–<10: 75`; `≥10: 95`                                              |
| Token age                        | `<1d: 100`; `1–<7d: 80`; `7–<30d: 60`; `30–<90d: 40`; `≥90d: 20`                                                          |
| 24h swap count                   | `<10: 100`; `10–<50: 80`; `50–<250: 60`; `250–<1,000: 40`; `≥1,000: 20`                                                   |

## Risk bands

|  Score | Band     |
| -----: | -------- |
|   0–24 | Low      |
|  25–49 | Moderate |
|  50–74 | High     |
| 75–100 | Critical |

## Missing, stale, and unreliable data

Evidence is scored only when it is marked observed, passes metric-specific validation, has valid source/field/time provenance, is not future-dated, and was observed no more than 15 minutes before evaluation. Evidence exactly 15 minutes old is fresh. Invalid values, invalid provenance, future timestamps, and explicit upstream unreliability are reported as `unreliable`; older observations are `stale`; absent contract fields are `missing`. These states never contribute metric score or coverage.

Coverage is the percentage of the total 100 metric weight with fresh usable evidence. To avoid treating absent fields as either safe or maximally dangerous, the engine calculates:

```text
observedRisk = weighted mean of usable metric scores
base = observedRisk × coverage + 50 × (1 − coverage)
uncertaintyPenalty = round(20 × (1 − coverage))
finalScore = clamp(round(base) + uncertaintyPenalty, 0, 100)
```

When no evidence is usable, the score is 70: a neutral baseline of 50 plus a 20-point uncertainty penalty. This is an uncertainty result, not a finding that a token has specific unsafe properties. A demo fixture may be scored to support the UI walkthrough, but its metrics carry `illustrative` quality and the report/UI labels its score as illustrative.

## Milestone 2 evidence mapping and limitations

The current snapshot maps provider-reported aggregate token-side reserves, 24h token volume (used only to form a turnover ratio), and the first returned top-pool creation timestamp. The turnover ratio is a coarse proxy; it cannot detect wash trading, self-dealing, or organic demand. The current contract does not provide reliable holder concentration, mint/freeze authority status, liquidity drawdown, realized volatility, token creation time, or swap counts. Those metrics are explicitly missing. The scorer does not use 24h price change as realized volatility, pool creation time as token age, or market volume as transaction count.

CoinGecko aggregate `total_reserve_in_usd` is labeled “token-side reserves” in the report because the MVP contract does not assert that it is an independently verified tradable depth at every price level. Pool age is a historical attribute and does not establish current pool stability. This score is a heuristic for research triage, not financial advice, an audit, or a trade recommendation.
