# Decision 0008: Terps-owned Solana perpetuals protocol

**Status:** Product and ownership direction accepted. M6.0 design is approved; M6.1 workspace and local harness are separately authorized. Economic choices remain proposals/open gates; later implementation requires explicit product-owner approval.

## Decision

TERPS will build its own Rust + Anchor Solana perpetuals program. It will not use or fork another perpetual protocol as the core execution engine. Protocol development and the hackathon demonstration target Solana devnet with valueless test collateral, preceded by deterministic local-validator work. SOL-PERP is the first proposed market. Meme-token markets require per-market oracle, liquidity, risk and security admission.

Use isolated margin and a Terps-owned market registry, collateral vaults, position accounting, margin checks, oracle validation, funding, liquidation, exposure controls and insurance/loss accounting. Separate the on-chain program, SDK, oracle validation, keeper and Next.js/Telegram app. Anchor accounts are canonical; SDK, UI, AI, keeper, database and off-chain research risk cannot replace program validation.

## Planning outcomes

- The full target account/PDA model, boundaries, lifecycle, margin/funding, oracle failure handling, liquidation, insurance, threat model and rollout are documented in [custom perpetuals protocol specification](../custom-perps-architecture.md).
- A staged M6 implementation plan defines prerequisites, deliverables, acceptance criteria and stop gates from design freeze through a conditional devnet demo in [Milestone 6 implementation plan](../milestone-6-implementation-plan.md).
- A bounded TERPS-owned LP vault is the recommended V1 counterparty for owner review because it supplies a known, capacity-limited counterparty for fills and liquidation. Compare it against bilateral quote-and-take and a custom CLOB; the LP requires separate risk capital and may be exhausted. It is not frozen or implementation-authorized. See [Decision 0012](0012-execution-liquidation-and-loss-policy.md).
- Pyth Pro/Lazer signed Solana payload is the preferred devnet oracle candidate. Official docs confirm a Solana Devnet verifier and list Crypto.SOL/USD as feed ID 6, but the end-to-end devnet transaction has not yet been tested. Keep executable devnet trading disabled until a signed-payload test passes under the M6.8 devnet gate (or a separately authorized M6.5 test-only deployment). Core/Receiver PriceUpdateV2 is a separate mode and its sponsored SOL/USD feed is documented on Solana Mainnet, not Devnet. See [Decision 0011](0011-solana-oracle-design-evaluation.md).
- M6.0 design recommendation: reject all price-dependent actions during stale, unavailable, divergent or unreliable oracle conditions; allow only safe isolated top-up, read-only reconciliation and intent invalidation. Freeze funding at the last settled index without catch-up. Oracle restoration enters a bounded recovery and reduce-only path; no stale/admin/keeper/AI fallback or generic price-free close exists. Fresh-price full close/full liquidation may create an explicit unpaid claim if LP cash is insufficient.
- The LP quote is derived on-chain from verified price/confidence, direction/size, resulting LP exposure, observed vault assets/liabilities, versioned risk parameters and user bounds. Opening capacity is limited by funded capital, stress loss, OI, minimum equity and a separate incremental settlement reserve. Insurance is a separate capped claims reserve: only finalized positive-PnL claims may participate after LP payment, bounded by actual vault balance and a per-market cap. It cannot fund quotes, reimburse LP losses or cover negative-equity receivables. See [Decision 0012](0012-execution-liquidation-and-loss-policy.md).
- The existing app, Telegram authentication, worker, token intelligence and deterministic research risk engine remain intact. AI has no transaction tools or authority. Postgres is for application identity/settings/alerts/cache metadata, not canonical balances or positions. Keeper is separate from Telegram processing.
- M6.1 establishes an isolated Rust/Anchor scaffold and local validator test harness under `protocol/`. The program contains no instructions or financial behavior; its public example ID is local harness wiring only. The harness skips transaction deployment and does not enable a market. See [protocol workspace instructions](../../protocol/README.md).
- The workspace isolation, pinned toolchain, validator choice, and root command bridge are recorded in [Decision 0013](0013-m61-rust-anchor-local-harness.md).

## Consequences and constraints

- M6.1 authorization is limited to the non-financial workspace and local harness. No account/ABI freeze, financial logic, oracle integration, market, trading UI, devnet/mainnet deployment, or real collateral is authorized by this ADR or the scaffold.
- Local-validator testing and review precede devnet. Devnet means test collateral only and does not satisfy M10.
- Real collateral, production deployment, mainnet markets and live trading require a separate M10 security package and explicit approval.
- Numeric margin, leverage, fees, funding, liquidation, oracle and exposure parameters remain unset until bounded and tested.
- The detailed responsive terminal guidance remains in the [TERPS design system](../terps-design-system.md); wallet/trading UI work remains outside M6 and is planned for M7.
