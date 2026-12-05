# Decision 0009: TERPS rebrand and illustrative research scenarios

**Status:** Accepted and implemented in Milestone 4.

## Decision

- TERPS is the product identity in the Mini App UI, metadata, errors, documentation, and local research-demo experience.
- Internal workspace packages and references use `@terps/*`; the root pnpm workspace package is named `terps`.
- Preserve the existing Postgres database/user and Docker volume names, the `longtail_session` auth cookie, CoinGecko and other provider environment-variable names, and the M3 `longtail-deterministic-risk` v1 algorithm ID. Renaming those values would require unnecessary local data, session, configuration, or API-contract migrations.
- Local demo mode exposes three deterministic scenarios: Ember (young pool), Wisp (deeper pool), and Pollen (thin pool with unusually high turnover). Each uses explicit `DEMO-*` token and pool identifiers, illustrative market values, and `demo-fixture` provenance. These are never presented as live tokens or provider observations.
- The M4 dashboard remains research-only. It does not add wallet signing, trading, AI analysis, voice processing, or protocol calls.

## Consequences

- A compatible package namespace migration is complete without changing persisted local Postgres data or existing Telegram auth cookies.
- The CoinGecko provider path remains in place for authenticated Telegram sessions. The local demo adapter returns only its fixture set and makes no provider or RPC request.
- The M3 algorithm identity remains unchanged for existing API consumers and deterministic-risk report tests.
- Demo market cap, FDV, volume, liquidity, price movement, and pool-age values are coherent sample inputs for UI and scorer demonstrations, but remain invented and unsuitable for trading decisions.
- New internal packages should use `@terps/*`; local database names and legacy public identifiers must only change through a separately reviewed migration.

See [the roadmap](../roadmap.md), [development setup](../development.md), and [the risk engine specification](../risk-engine.md).
