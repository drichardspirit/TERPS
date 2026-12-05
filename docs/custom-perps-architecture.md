# Terps custom perpetuals architecture

**Status:** Target architecture and review baseline. Protocol implementation has not started; it is scheduled for Milestone 6. All protocol development and the hackathon demonstration target Solana devnet with valueless test collateral.

## Product and protocol constraints

- The product is **TERPS**. The execution engine will be Terps-owned Rust + Anchor code. Do not use or fork another perpetual protocol as the core engine.
- Start with **SOL-PERP**. Consider meme-token markets only after the SOL market's oracle, margin, funding, exposure, and liquidation paths pass the admission criteria below.
- Use isolated margin: each position is collateralized and liquidated independently. One position cannot draw on another position or a user's unrelated wallet balance.
- The on-chain program is the authority for market configuration, collateral accounting, position state, margin checks, funding settlement, and liquidation eligibility. A UI, AI agent, API, keeper, database, or risk score cannot override those checks.
- Existing Milestones 0–3 remain intact. The repository still uses technical identifiers such as `@longtail/*`, the `longtail` local Postgres database, and `COINGECKO_API_KEY`. These implementation identifiers are not the Terps brand and are not renamed by this documentation-only change. The planned M4 implementation must decide and perform any compatible source/configuration migration.

## System boundaries

```mermaid
flowchart LR
  Wallet[User wallet] --> Web[apps/web\nTerps Mini App and HTTP API]
  Web --> SDK[packages/perps-sdk\nunsigned instructions and account decoding]
  SDK --> Program[protocol/programs/terps_perps\nRust + Anchor source of truth]
  Program --> Cluster[Solana devnet]
  Keeper[apps/keeper\nmonitor, crank, liquidate] --> Cluster
  Keeper --> OracleValidation[packages/oracle-validation\noff-chain monitoring]
  Oracle[Oracle feed accounts] --> Program
  Oracle --> OracleValidation
  Worker[apps/worker\nTelegram updates and jobs] --> Web
  Web --> DB[(Supabase Postgres\nauth, preferences, history, alerts)]
```

| Boundary          | Owns                                                                                                                           | Must not own                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Anchor program    | Protocol state transitions, account validation, collateral transfers, margin/funding math, liquidation checks, protocol limits | UI policy, Telegram identity, API keys, keeper discretion, AI output                                          |
| TypeScript SDK    | IDL/types, PDA derivation, account decoding, instruction construction, transaction simulation helpers                          | Secret custody, alternate margin decisions, a second source of truth for balances or eligibility              |
| Oracle validation | On-chain feed parsing and checks; off-chain feed health and alerting                                                           | Trust in a keeper-supplied price or frontend-supplied validation result                                       |
| Keeper            | Observe accounts and feeds; submit permissionless funding/liquidation/maintenance transactions                                 | Custody of user collateral, deciding liquidation eligibility, changing positions outside program instructions |
| `apps/web`        | Telegram Mini App and browser terminal, market research, transaction preview, wallet signing request, position display         | Holding user signing keys, claiming an unsigned preview is an executed trade, bypassing program checks        |
| `apps/worker`     | Telegram webhooks, NLP/voice jobs, notifications, scheduled application tasks                                                  | Protocol keeper duties or authoritative trading state                                                         |
| Postgres          | User identity, preferences, watchlists, alert state, cache and transaction references                                          | Canonical collateral, position, funding, oracle, or liquidation state                                         |

The dependency direction is one way: application clients call the SDK; the SDK encodes instructions and reads accounts; the program validates and commits state. The browser signs user transactions. The keeper has a separate operational identity and submits only protocol instructions that are valid without keeper trust. The existing risk engine remains an explainable research signal; it does not set on-chain leverage or approve trades.

### Proposed repository layout

```text
protocol/
  Anchor.toml
  Cargo.toml
  programs/terps_perps/       # Anchor program and on-chain oracle adapters
  tests/                      # local-validator and program integration tests
packages/perps-sdk/           # generated/reviewed IDL types, PDAs, instructions, decoders
packages/oracle-validation/   # provider-neutral off-chain feed health and normalization
apps/keeper/                  # separate monitoring/cranking/liquidation process
apps/web/                     # existing Next.js Telegram Mini App and browser application
apps/worker/                  # existing Telegram webhook and application-job process
```

These paths describe the target architecture; no directories or protocol code are created by this planning change. Keep the `Anchor.toml` and Rust workspace under `protocol/` to isolate Rust builds and generated artifacts from the pnpm application workspace. Publish the IDL as a reviewed SDK input; never make runtime execution depend on a stale checked-in IDL.

## Anchor program account model

Use deterministic PDAs with fixed-width seed encodings and explicit account version fields. The seed recipe is part of the public SDK contract; changing it later requires a migration plan.

| Account                                       | Suggested PDA seeds                                | Responsibilities and key fields                                                                                                                                                                                                           |
| --------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProtocolState`                               | `b"protocol"`                                      | Account version, admin/config authority, pause state, market-ID allocator, protocol fee destination, upgrade/guardian references. Devnet may use a controlled test authority; a live launch requires a reviewed multisig/timelock design. |
| `Market`                                      | `b"market", market_id_le`                          | Stable market ID, symbol, status, base/quote identity, oracle account identities, margin/funding/fee/exposure parameters, leverage cap, open interest, config version.                                                                    |
| `CollateralVault` authority and token account | `b"collateral_vault", market, collateral_mint`     | Market-scoped vault authority and SPL token account. Verify mint, token program, vault authority, and market association on every transfer.                                                                                               |
| `Position`                                    | `b"position", market, owner, position_id_le`       | One isolated position: owner, side, signed base size, entry/fill data, raw collateral amount, accrued funding snapshot, fees, lifecycle/version, and unique client order ID.                                                              |
| `FundingState`                                | `b"funding", market`                               | Cumulative funding index, last update time, rate state, and market-level funding status. It may be colocated with `Market` if account-lock and size measurements support that choice.                                                     |
| `InsuranceVault` authority and token account  | `b"insurance_vault", market, collateral_mint`      | Market-scoped insurance capital and accounting. It cannot silently borrow another market's funds.                                                                                                                                         |
| `TraderNonce`                                 | `b"trader_nonce", owner`                           | Monotonic user sequence for idempotent order/position requests across newly signed transactions.                                                                                                                                          |
| `OrderReceipt` (if needed)                    | `b"order_receipt", owner, market, client_order_id` | Optional durable instruction receipt for client retries and transaction reconciliation. Avoid unbounded receipt growth; choose retention/close semantics before implementation.                                                           |

### Registry and configuration

Only a registry-authorized instruction may create a market or change its risk parameters. `Market` configuration should include:

- Status: `initializing`, `active`, `reduce_only`, `paused`, or `settling`.
- Stable base/quote identity, collateral mint and token program, oracle feed keys, feed format/version, and market config version.
- Price/base/collateral precision, minimum order size, tick/lot size, fee schedule, funding cadence/rate bounds, and stale/confidence limits.
- Initial and maintenance margin requirements, liquidation buffer/penalty/reward caps, maximum user notional, maximum market open interest by side, and maximum leverage.
- Exposure and concentration caps plus an emergency pause path.

Config updates must validate invariants together, emit an event, and be auditable by config version. A live system must use stronger admin controls than a devnet demo; the exact multisig, delay, and guardian separation remain open decisions.

### Vault and isolated-collateral accounting

Deposits use a checked SPL token transfer into the market's collateral vault. A position records its own collateral liability and cannot consume another position's collateral, even though the vault token account may physically aggregate tokens. Withdrawals are limited to settled free collateral for that same position and must pass current margin checks. Track actual token-account amount, position collateral, realized PnL, fees, funding, insurance flows, and any unsettled claims separately; reconcile them in an invariant test and monitoring dashboard.

Do not treat a vault balance as proof that the protocol is solvent. Winning PnL must be funded by the opposite side, a defined liquidity/counterparty mechanism, and/or bounded insurance capital. The execution/clearing model and loss waterfall must be decided before real economic tests.

## Position lifecycle and instructions

Proposed user instructions:

1. `open_position`: validate signer, sequence/client ID, active market, allowed collateral, fresh oracle, execution/limit bounds, minimum size, initial margin, leverage, per-user and market exposure; then transfer/lock collateral and record the fill.
2. `add_isolated_collateral`: add only to the specified position and emit a collateral event.
3. `reduce_position` / `close_position`: settle funding first, calculate realized PnL and fees with conservative rounding, decrease exposure, transfer only available proceeds, and close the account when its final liabilities are settled.
4. `withdraw_isolated_collateral`: check the post-withdrawal position against initial-margin requirements and retain any amount needed for fees/funding.
5. `crank_funding`: permissionless update within the configured elapsed-time and rate bounds.
6. `liquidate_position`: independently verify a valid current price and maintenance-margin breach, apply configured liquidation size/penalty/reward, settle available collateral, and route any deficit through the defined insurance/loss waterfall.
7. Admin operations: initialize protocol/market, update a validated market config, pause/resume, and manage collateral/oracle allowlists under the authority policy.

Each state-changing instruction checks account owners, program IDs, PDA seeds/bumps, mint and token-program identities, signer authority, market status, and account relationships. User intent is not trusted merely because an API or wallet UI validated it. The program must reject invalid transitions atomically.

The execution mechanism is an explicit **pre-M6 design gate**. The on-chain program must own all final settlement and risk checks, but the product still needs to select how counterparties/fills are created: a custom on-chain book with a matching crank, a custom liquidity pool/AMM, or another Terps-owned mechanism. Do not leave execution price, counterparty solvency, mark-price formation, or liquidation fills to an undocumented keeper convention.

## Price, PnL, margin, and funding

Let signed base quantity `q` be positive for a long and negative for a short, entry price `E`, and validated mark price `M`. Conceptually:

```text
unrealized_pnl_quote = q × (M - E)
notional_quote       = abs(q) × M
equity               = isolated_collateral + unrealized_pnl
                       - accrued_funding - accrued_fees
initial_requirement  = ceil(notional × initial_margin_bps / BPS)
maintenance_required = ceil(notional × maintenance_margin_bps / BPS)
```

The actual program uses normalized integer units, not floating point. Conversion into the collateral mint's raw units must be explicit and identical in the Rust program, SDK previews, and shared test vectors. Position side, size, entry price, funding index, collateral, and fees are stored in fixed-width integer fields.

The protocol must distinguish oracle/reference, execution, and mark prices. The selected execution model determines fill and mark formation. Liquidations and margin checks must use a documented conservative mark and an on-chain validated oracle reference; a frontend chart value is never authoritative.

Funding uses a cumulative per-base-unit index so a keeper can update market state without iterating all positions. A position settles the index delta on increase, reduce, close, and liquidation. Choose a sign convention, premium source, cadence, rate cap, and clamp behavior before code. A positive funding rate should have one documented payer/receiver convention, verified by shared Rust/TypeScript vectors and invariants. Bound elapsed time per crank so a delayed keeper cannot apply an unbounded catch-up update.

## Oracle interface and failure behavior

The provider adapter may differ, but every normalized observation should expose at least:

```text
feed identity, base/quote identity, signed price, exponent/precision,
confidence interval, publish timestamp, trading/status flags, provider version
```

On-chain validation is authoritative and should verify:

- The account owner/program and exact feed key are allowlisted for the market.
- The reported asset pair and status are expected; price is positive and exponent is within supported bounds.
- The observation is not future-dated beyond a small configured clock-skew allowance and is newer than the market's maximum age.
- Confidence-to-price ratio and any cross-feed divergence are within configured limits.
- Arithmetic normalization is checked before use; invalid, zero, or overflowing values fail closed.

`packages/oracle-validation` is for off-chain normalization, freshness monitoring, disagreement alerts, and test vectors. It can warn the UI and keeper, but it cannot make a feed valid for the program. Do not commit to a concrete oracle provider until its current Solana account format, devnet SOL feed availability, update cadence, confidence semantics, and license/support constraints have been verified from its official documentation.

Failure policy:

- Invalid/stale/confidence-failing oracle: reject new or increasing risk and funding updates that require that price; mark the market `reduce_only` or `paused` according to the configured outage policy.
- Never liquidate using a stale or keeper-supplied price.
- Risk-reducing close/reduce behavior during an outage must be explicitly designed with the execution model; do not claim users can exit if the program cannot price settlement safely.
- Emit an outage state, preserve the last valid observation for diagnostics only, and require fresh validated observations plus authorized recovery to resume risk-increasing instructions.
- Document and test whether funding is suspended, capped, or settled after recovery. Avoid retroactively applying an unbounded outage-period rate.

Oracle-outage exit policy is a blocking decision before M6. Stopping liquidations protects against false liquidation but can allow losses to grow; using stale marks risks unfair settlement. Both cases need simulation and clear UI communication.

## Liquidation and keeper design

Liquidation eligibility is recalculated by the program from current account state, settled funding/fees, a current validated oracle/mark, and maintenance requirement. The keeper only identifies candidates and submits a permissionless instruction; it cannot supply the eligibility result or set the reward. The program should enforce a bounded close size and, for v1, choose either full close or a carefully specified partial close before implementation.

Market configuration bounds the liquidation penalty and keeper reward. Pay a keeper only after a successful state transition, cap the reward by collected penalty/available collateral, and define the remainder's destination. Failed eligibility checks must not pay rewards. Permissionless keepers should be replaceable; the protocol should not depend on one allowlisted server for safety-critical updates.

`apps/keeper` should run separately from `apps/worker`, use RPC subscriptions plus periodic account reconciliation, re-read state before submission, simulate transactions, back off on stale RPC/oracle responses, and alert on failed or delayed cranks. Keeper logs/metrics are operational evidence, not canonical state. The key used to pay transaction fees must have minimal privileges, be kept outside the web app, and be rotatable. Funding and liquidations remain constrained by on-chain permissions and validation.

## Insurance and loss accounting

Use a market-scoped insurance vault with explicit inflows (configured protocol-fee share, liquidation penalties, and authorized devnet capital) and outflows (only defined bad-debt settlement). Emit every transfer and update an auditable balance. Never socialize a deficit or take funds from a different market implicitly.

Before implementation, choose the loss waterfall when a position's collateral is exhausted and the counterparty cannot pay: insurance coverage cap, market pause behavior on insurance depletion, and whether a residual deficit is handled by a protocol-owned ADL/social-loss mechanism or remains an explicit bad debt. The demo must display insolvency/paused states rather than manufacture a successful settlement. This choice depends on the execution model and is a blocker for M6's solvency invariants.

## Exposure controls and rollout

Enforce limits both in the program and display them in the SDK/UI:

- Maximum leverage and initial/maintenance margin per market.
- Maximum per-position and per-user notional.
- Maximum market open interest and separate long/short exposure.
- Order size, price deviation, and collateral mint allowlists.
- Per-market pause/reduce-only controls and protocol-wide emergency pause.
- Liquidation fee/reward bounds and insurance coverage thresholds.

Parameter values are not set in this document. Start with conservative devnet test values and change only through versioned config transactions and review. The M3 research risk score can inform the interface and future market admission, but program risk limits must not depend on an AI result or client-provided score.

### SOL-PERP first

The first market is SOL-PERP quoted and margined in a devnet test collateral mint. It must pass local-validator invariant and liquidation scenarios, oracle outage recovery tests, max-exposure and leverage tests, and a devnet-only wallet flow. The demo must clearly label the cluster and worthless test collateral. No live collateral or production transaction is in scope.

### Admission criteria before meme-token markets

Do not list an arbitrary token. For each candidate market, require:

1. A specifically approved mint, decimals, token program, and transfer behavior; reject unsupported Token-2022 extensions, hooks, transfer fees, freeze/mint authority risks, or unknown behavior until the protocol explicitly supports them.
2. A reliable independent price source and sufficient market depth for the selected execution model, with validated identity, freshness, confidence, and manipulation resistance.
3. Market-specific leverage, open-interest, order-size, liquidation, and insurance limits derived from stress tests, not copied from SOL-PERP.
4. Tests for gaps, low liquidity, oracle divergence/outage, extreme volatility, failed liquidation execution, and insurance depletion.
5. A clear UI risk notice and a deterministic, auditable market configuration review.

Meme markets remain devnet/test-collateral experiments in M9. A real-collateral listing belongs behind the separate M10 security gate and explicit approval.

## Replay protection, integer arithmetic, and account safety

- Solana transaction signatures prevent replay of the same signed transaction, but a retried intent can be signed as a new transaction. Use a per-owner monotonic sequence or durable unique client-order ID so retries cannot open a duplicate position silently.
- Check every arithmetic operation and conversion. Use `checked_add`, `checked_sub`, `checked_mul`, and `checked_div`, bounded exponents, and safe intermediate widths. Convert only after range checks; reject overflow rather than wrap or saturate.
- Use explicit rounding: margin requirements, fees, and liabilities round up; positive PnL credits round down; negative PnL debits round conservatively against the position. Define dust treatment and verify no rounding loop can create value.
- Never use `f32`/`f64` for protocol accounting. Use shared golden vectors for fixed-point conversions, PnL, funding, fee, and margin calculations.
- Validate every PDA seed/bump, owner, signer, mint, token program, oracle feed, and market relationship. Do not accept caller-supplied unchecked accounts or default accounts as valid.
- Keep instruction account size, compute units, and account locks bounded. Do not iterate all user positions in one instruction; use per-position settlement and market-level aggregates with invariant reconciliation.
- Define account versioning and upgrade/migration behavior before test deployments. Keep upgrade authority isolated from the keeper and web service.

## Testing and devnet operations

1. **Pure math:** Rust unit tests plus TypeScript SDK vectors for precision conversion, PnL, funding, margin, fee, liquidation thresholds, caps, and rounding boundaries.
2. **Property/invariant tests:** position transitions preserve collateral accounting; exposure never exceeds caps; invalid oracle data cannot increase or liquidate risk; close is idempotent under the nonce policy; no operation creates collateral; funding debits/credits reconcile; insurance cannot underflow.
3. **Local validator:** Anchor integration tests for every instruction, account-seed/owner rejection, SPL transfer behavior, oracle valid/stale/future/confidence cases, replay attempts, paused states, liquidation, deficits, config updates, and compute budget.
4. **Adversarial tests:** Rust fuzz/property harnesses and transaction-sequence tests for integer extremes, exponent extremes, duplicate instructions, reordered accounts, concurrent updates, stale caches, keeper retries, and boundary rounding.
5. **Devnet:** deploy only after local tests pass; use a new test collateral mint, a restricted devnet admin, smoke-test open/add/reduce/close/liquidate, simulate outage, and publish test addresses/config versions in the demo runbook. Devnet success is not an audit or live-readiness claim.

## Principal risks and blocking decisions

1. **Execution/clearing model and counterparty solvency.** Choose custom book, custom liquidity pool, or another Terps-owned mechanism. This determines entry/exit pricing, mark price, liquidation execution, and whether PnL is payable.
2. **Oracle.** Verify official provider docs and devnet feed availability; choose feed identity, confidence/deviation rules, outage handling, and emergency exit behavior.
3. **Collateral/token program.** Choose a devnet test mint and supported SPL Token behavior; decide whether Token-2022 support is excluded for v1.
4. **Funding model.** Select premium/mark definition, rate formula, cadence, caps, recovery after keeper downtime, and payer/receiver sign convention.
5. **Liquidation.** Choose full versus partial close, execution mechanism during stress, penalty/reward limits, and who absorbs slippage.
6. **Loss waterfall.** Decide insurance target/cap, market pause threshold, and residual bad-debt policy; prove conservation in tests.
7. **Admin/upgrades.** Define devnet key controls and eventual production multisig, timelock, guardian powers, and key rotation.
8. **Precision and parameters.** Select base/price/collateral scales, tick/lot sizes, fees, leverage, exposure caps, and margin buffers only after economic simulations.
9. **Wallet support and user signing.** M7 must verify current Telegram Mini App wallet capabilities, chain switching, and signing behavior before choosing a concrete connector.
10. **Security.** Reentrancy/CPI/account-validation issues, oracle manipulation, keeper outages, integer errors, and insolvency remain material risks; independent review is mandatory before any live-collateral proposal.
