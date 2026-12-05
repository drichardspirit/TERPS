# Decision 0008: Terps-owned Solana perpetuals protocol

**Status:** Product direction accepted; implementation is deferred to M6 and protocol parameters remain unresolved.

## Decision

Terps will build its own Rust + Anchor Solana perpetuals program. It will not use or fork another perpetual protocol as the core execution engine. Protocol development and the hackathon demonstration are Solana devnet-only with valueless test collateral. SOL-PERP is the first market; meme-token markets are considered only after a controlled, per-market admission review.

The protocol will use isolated margin and own its market registry, collateral vaults, position accounting, margin checks, oracle validation, funding, liquidation, exposure limits, and insurance/loss accounting. The protocol program, TypeScript SDK, keeper, oracle validation, and Next.js/Telegram application are separate components. The Anchor program is the source of truth and validates every state transition; SDKs, UI, AI, keepers, databases, and off-chain risk reports cannot replace those checks.

## Consequences

- The existing Next.js app, Telegram authentication, worker, token intelligence, and deterministic risk engine remain intact. M4 handles the TERPS UI/source rebrand; M6 is the first protocol implementation milestone.
- Custom protocol work needs a pre-M6 decision on the execution/clearing model, counterparty solvency, mark-price formation, oracle provider and outage policy, collateral token program, funding formula, liquidation mode/incentives, and loss waterfall.
- Local-validator math/invariant tests and devnet integration with test collateral precede any real-collateral discussion. Devnet deployment does not satisfy the separate M10 security gate.
- Postgres is for application identity, preferences, watchlists, alerts, and cached/history metadata, not canonical protocol balances or positions. Keep the keeper separate from Telegram update processing.
- Live trading, production deployment, real collateral, or mainnet market activation require a separately approved M10 security package. This decision is not authorization for that work.

See [custom perps architecture](../custom-perps-architecture.md), [milestone roadmap](../roadmap.md), and [TERPS design system](../terps-design-system.md) for the detailed target design and unresolved decisions.
