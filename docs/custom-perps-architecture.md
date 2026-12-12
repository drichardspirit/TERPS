# TERPS custom perpetuals protocol specification

**Status:** M6.0 design baseline approved. M6.1 is limited to an inert Rust/Anchor workspace and local validator harness in `protocol/`; no SDK, keeper, oracle adapter, market, or trading functionality has been created. Accounts, seeds, execution, and economic parameters remain proposals and are not frozen by the scaffold. M6 targets Solana local validator first, then devnet with explicitly valueless test collateral after separate approval. Production use and real collateral are out of scope and require the separate M10 gate.

## 1. Protocol invariants

TERPS owns the perpetuals engine and will implement its on-chain rules in Rust + Anchor. It will not use or fork Drift or another perp protocol as the execution core. Start with isolated-margin SOL-PERP.

- The program is canonical for market configuration, collateral claims, positions, funding, margin, exposure and liquidation eligibility.
- The program validates each price account and financial state transition. An API, keeper, SDK, wallet, AI response, database, CoinGecko response or UI calculation cannot authorize an instruction or override protocol checks.
- One position's collateral cannot cover another position or market. Physical vault aggregation does not merge accounting liabilities.
- Open interest changes only through a fill with an identified counterparty and bounded execution price. Do not imply unbacked liquidity through a virtual price or synthetic fill.
- Stale, unavailable, invalid or materially divergent oracle data blocks risk-increasing actions and oracle-dependent settlement. No keeper-supplied or admin-published price is a production oracle.
- Financial math uses checked integers. Floating point is display-only.
- Local validator comes first; devnet uses a separately identified test mint. No real collateral or production deployment is authorized.
- The protocol has no dependency on Telegram, Next.js, AI, CoinGecko or application persistence.

## 2. Proposed architecture and boundaries

| Component                                    | Owns                                                                                                                                          | Must not own                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| protocol/programs/terps_perps                | Account constraints, market transitions, token transfers, price validation, fixed-point math, margin, funding, liquidation, limits and pauses | Telegram identity, AI, provider API secrets, keeper discretion or off-chain authorization |
| packages/perps-sdk (planned M7)              | Reviewed IDL/types, PDA derivation, decoding, instruction construction and simulation helpers                                                 | Key custody, canonical balances or substitute risk checks                                 |
| packages/oracle-validation (planned M6)      | Provider health, normalization, monitoring, alerts and test vectors                                                                           | Making invalid data valid or supplying authoritative program prices                       |
| apps/keeper (planned M6)                     | Observe state, identify maintenance work, submit permissionless instructions, reconcile and alert                                             | Custody, admin configuration, eligibility decisions or price writing                      |
| apps/web                                     | M7+ display, unsigned transaction review, wallet signing request and reconciliation UI                                                        | Wallet key custody or protocol decisions                                                  |
| apps/worker                                  | Existing Telegram webhook, NLP/voice and notifications                                                                                        | Keeper duties or canonical trading state                                                  |
| packages/database / Postgres                 | User settings, watchlists, alerts, read caches and transaction references                                                                     | Canonical collateral, positions, funding, market config or liquidation status             |
| packages/risk-engine / packages/intelligence | Existing research score and narrative, isolated from execution                                                                                | Margin inputs, score modification, authorization or transaction creation                  |

The dependency direction is application → SDK → program. Oracle services expose provider data that the program validates. The keeper submits public instructions. No server signs a user's trade. Postgres may cache chain reads but must track slot/signature and reconcile; it is never protocol truth.

Target layout (planning only): protocol/Anchor.toml, protocol/Cargo.toml, protocol/programs/terps_perps, protocol/tests, packages/oracle-validation, packages/perps-sdk (M7), apps/keeper, apps/web, and apps/worker. Keep Rust artifacts separate from pnpm and ignore build outputs, validator ledgers, keys and logs. IDL is versioned/reviewed and clients pin a compatible version. Existing packages/trading is an empty dependency-only placeholder; before M7, decide whether to repurpose, replace or remove it. Do not maintain duplicate SDKs.

## 3. Anchor accounts and PDAs

Seeds are a proposed public interface, not a frozen ABI. Use fixed-size seeds, little-endian fixed-width integer encoding, account version fields and checked bumps. Validate owner program, PDA/bump, market linkage, signer, mutability, token mint/program and account relationships on each instruction. Do not seed PDAs with variable-length strings.

| Account                                       | Proposed seeds                                          | Relationship and principal state                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| ProtocolState                                 | [b"protocol"]                                           | Singleton; schema version, registry, config authority, pause guardian, upgrade reference, global pause and fee policy            |
| MarketRegistry                                | [b"market_registry"]                                    | Linked by state; monotonic market ID allocator and registry version                                                              |
| Market                                        | [b"market", market_id_le_u32]                           | Market identity/lifecycle mode, pause-reason flags, collateral/oracle refs, risk params, OI totals and config version            |
| MarketOracleConfig                            | [b"oracle_config", market_pubkey]                       | Provider type/program/account/feed identity, pair, age/confidence/divergence limits and version                                  |
| OracleRecoveryState                           | [b"oracle_recovery", market_pubkey]                     | Pause/intent/recovery epochs, last unique timestamp, observation window and pending position-health counters                     |
| FundingState                                  | [b"funding", market_pubkey]                             | Cumulative funding index, last settle time/slot, bounded rate and pause state                                                    |
| MarketVaultAuthority                          | [b"collateral_vault", market_pubkey, collateral_mint]   | PDA authority for that market's token ATA                                                                                        |
| MarketLPVaultAuthority                        | [b"lp_vault", market_pubkey, collateral_mint]           | PDA authority for separate market-making capital; never shares the insurance account                                             |
| LPState                                       | [b"lp_state", market_pubkey]                            | LP equity, opposing exposure, opening quote capacity, close/liquidation settlement reserve and config version                    |
| InsuranceVaultAuthority                       | [b"insurance_vault", market_pubkey, collateral_mint]    | PDA authority for market insurance ATA                                                                                           |
| InsuranceState                                | [b"insurance_state", market_pubkey]                     | Observed vault balance, per-market payout cap, eligible-claim epoch/allocation and paid/unpaid totals                            |
| SettlementClaim                               | [b"settlement_claim", market_pubkey, claim_id_le_u64]   | Immutable beneficiary, fixed unpaid positive claim, LP amount paid, insurance allocation and claim epoch; no further PnL/funding |
| TraderMarketState                             | [b"trader_market", market_pubkey, owner]                | Monotonic nonce, open-position reference/count and per-user exposure                                                             |
| Position                                      | [b"position", market_pubkey, owner, position_id_le_u64] | Side/signed quantity, entry, isolated collateral, funding snapshot, fees, lifecycle and last recovery epoch                      |
| Order (future, not V1)                        | [b"order", market_pubkey, owner, order_id_le_u64]       | Optional standing limit order; V1 uses signed one-shot LP quotes and has no public order book                                    |
| MarketAccounting (subject to size/lock tests) | [b"market_accounting", market_pubkey]                   | Long/short OI, open-position count, recovery checks, claim liabilities, impaired receivables, bad debt and reconciliation totals |

Integer seeds are fixed-width little-endian; pubkeys are 32 bytes. The token vault itself is an SPL Associated Token Account owned by the vault-authority PDA; it is not a TERPS PDA. ATA derivation includes associated-token program, token program and mint. Validate address, authority, mint, token program and market linkage for every CPI.

### Registry and market configuration

Only the config authority referenced by ProtocolState may create markets or change risk config. The guardian is pause-only. Market creation allocates a monotonic ID and emits a versioned config event. Config changes validate coupled fields atomically; base/quote identity and collateral mint are immutable. Oracle, collateral, leverage, margin or LP quote changes require pausing new risk; open positions need a reviewed migration/settlement policy.

Market config includes:

- Stable ID and base/quote identity (initially SOL/USD-indexed SOL-PERP), decimals and integer scales.
- Exact collateral mint, token program and allowlist.
- Oracle adapter/program/account/feed, freshness/confidence policy and version.
- Lifecycle mode: initializing, active, oracle_paused, oracle_recovering, recovery_reduce_only, permanently_disabled, settling or closed. Store capacity, settlement, insurance-claims-pending, insolvency and guardian/governance causes in independent pause-reason flags; faults can coexist and must not overwrite each other.
- Minimum size, tick/lot, max position/user notional, max fill size, gross and directional OI, max leverage.
- LP quote spread/inventory policy bounds, per-side opening capacity, minimum LP equity, and a separate close/liquidation settlement reserve.
- Initial/maintenance margin, buffer, fees, funding cadence/rate cap, liquidation mode/penalty/reward and insurance cap.
- Risk config version, active pause-reason flags and pause/recovery epochs.

Numeric values are deliberately unset. M6.0 must bound parameters through arithmetic analysis, adversarial testing and solvency simulations before a market is active.

### Market-state actions and recovery gates

The status names below distinguish lifecycle phases from simultaneous pause reasons. The implementation should store a core lifecycle mode plus a checked pause-reason bitset (or equivalent explicit fields), not a single enum that can hide an insolvency reason behind an oracle pause. The effective action set is the intersection of every active reason and the lifecycle mode; permanent disable overrides all risk-increasing permissions.

Every price-consuming instruction validates current oracle quality even when the stored market mode is `active`; a stale or invalid observation fails closed. A failed Solana transaction cannot persist a pause because its writes roll back. Therefore a separate permissionless health-check may persist only enumerated on-chain-verifiable pause reasons (oracle age, an authenticated exact-feed observation that fails configured quality, actual LP/insurance balance floors or ledger mismatch), while a guardian may pause on an observed incident. Unauthenticated/wrong-feed data cannot cause a persistent permissionless pause. Every new pause reason advances the market intent epoch in that same successful instruction. The health-check cannot publish or select a price. An off-chain divergence alert may ask the guardian to pause; it cannot make a price authoritative.

| State                      | Allowed action and exit condition                                                                                                                                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `active`                   | Normal program-validated actions while the oracle, LP and accounting checks pass.                                                                                                                                                                                                     |
| `capacity_paused`          | Reject open/increase when a funded capacity/floor fails. With a healthy oracle, permit only reductions, closes and liquidations whose settlement is payable. Return to `active` only after actual LP funding and all derived floors reconcile.                                        |
| `oracle_paused`            | Reject every price-dependent action. Allow safe isolated collateral top-up and read-only reconciliation. Enter recovery only after the configured source is again valid.                                                                                                              |
| `oracle_recovering`        | Count unique, monotonic, fresh verified observations across the configured recovery span; no position changes. Advance only when the approved count/span/quality gates pass.                                                                                                          |
| `recovery_reduce_only`     | Block new exposure. Recheck every open position against current data; allow fresh-price user reductions/full closes and eligible liquidations. A positive payout shortage can become an explicit claim only on a full close/full liquidation.                                         |
| `settlement_paused`        | Oracle is valid but LP settlement cash is insufficient. Block new exposure; allow only fresh-price full closes or eligible full liquidations, recording any unpaid positive net PnL as a `SettlementClaim`. A partial reduction that would leave an unpaid amount rejects atomically. |
| `insurance_claims_pending` | No open positions remain. Freeze claim membership and pro-rata allocations for a claim epoch; only the capped, direct claimant payments and reconciliation are allowed.                                                                                                               |
| `insolvency_paused`        | A bad debt, impaired negative-equity receivable or unresolved claim exists. No new exposure or LP withdrawal. Fresh-price reductions/liquidations and the separately defined claim process may continue to resolve risk.                                                              |
| `permanently_disabled`     | Terminal for new exposure. Preserve positions, collateral, claims and debt. Process only a separately reviewed safe resolution after valid pricing is available; do not erase accounts or relabel liabilities as paid.                                                                |
| `closed`                   | Reach only after no open positions, no unpaid claims/debt, and all vault/accounting balances reconcile.                                                                                                                                                                               |

Resume `active` only from a recoverable pause after fresh-source quality and recovery-window gates pass, every open position has been checked, any recovery liquidations are resolved, unpaid claims and bad debt are zero, token and liability ledgers reconcile, LP equity and settlement reserves meet their independently derived floors, insurance meets its approved floor, and the authorized config/multisig authority records the transition. A guardian cannot resume. A `permanently_disabled` market never resumes; a future market requires a new ID/config review. The insurance floor is not presumed to be nonzero or sufficient: M6.0 must justify it from the chosen loss policy, and an unapproved floor keeps the market disabled.

Pause triggers are measurable against approved config and on-chain state: current time minus the last accepted source update exceeds `oracle_max_age`; a verified observation violates configured confidence/normalization limits; an on-chain authenticated multi-source check exceeds its divergence threshold; actual LP equity or cash reserve falls below its derived floor; insurance actual balance falls below its justified floor; or token/vault/accounting reconciliation fails. A failed user transaction rejects but does not persist the pause; a health-check or guardian transaction must commit it. Permanently disable new exposure when `outage_elapsed` exceeds `T_outage`, where `T_outage` is the largest modeled outage horizon for which the funded LP scenario set remains within approved equity/reserve and loss-tolerance floors; also permit authorized disable for confirmed feed/verifier retirement or compromise, irreparable accounting mismatch after reconciliation, or insolvency that has no approved recapitalization/resolution path. These events do not make existing positions settleable. If the scenario model cannot justify a finite `T_outage`, executable markets remain disabled. No fixed time or balance is chosen without evidence.

## 4. Collateral and isolated margin

V1 uses one allowlisted classic SPL Token test mint with no economic value and a clearly labeled local/devnet mint authority. Reject arbitrary mints. Token-2022 and extensions (transfer fees, hooks, confidential transfers, permanent delegate, freeze/default-state and non-transferability) are unsupported until separately designed and tested.

Deposits transfer exact raw units to a market vault and credit only the specified position. Validate the token-account delta; fee-on-transfer assets are unsupported. Withdrawals require that the specific position pass initial-margin checks after funding, fees and conservative PnL are settled. No implicit collateral sharing across positions, markets, LP capital or insurance.

A vault balance does not prove solvency. Reconcile raw token assets against position collateral claims, settlement liabilities, funding/fees, insurance, protocol fees and bad debt. Every permitted flow is explicit and invariant-tested. Settlement depends on the execution model; no winning claim may be paid by minting or double-counting assets.

### LP quote function, capital and capacity

The recommended V1 model uses a separately funded TERPS LP vault as the direct counterparty. It is distinct from user isolated margin and insurance. LPState records actual token assets, outstanding counterparty liabilities, signed net exposure, opening capacity, locked settlement reserve and drawdown status. Only an observed on-chain transfer to the LP vault counts as funded capacity; UI estimates, expected deposits and insurance balances do not.

Proposed deterministic quote for a user trade direction `s` (`+1` when the user buys/increases long, `−1` when the user sells/increases short), requested base size `q`, validated index price `P`, confidence width `c`, and current signed LP base exposure `x`:

- Resulting LP exposure: `x' = x − s·q`.
- Relative confidence: `r_c = c / P`; reject if the observation or confidence is outside configured limits.
- Inventory skew: `k = clamp(−κ·x'/C_side, −k_max, +k_max)`, where `C_side` is the reviewed funded exposure limit in the resulting direction.
- Half-spread: `h(q) = h_base + I(q/C_available) + G(r_c)`, where `I` is nonnegative and monotonic in size/utilization, and `G` widens the quote with relative oracle confidence. If `C_side <= 0` or `C_available <= 0`, reject before division; reject `q > C_available` before quote evaluation.
- Execution quote: `Q = P·(1 + k + s·h(q))`.

Required inputs are a currently valid provider-verified `P` and confidence width `c`, exact market/feed/config version, trade side `s`, absolute requested base quantity `q`, current LP exposure `x`, observed LP-vault balance/liabilities, remaining per-side and gross OI, the versioned risk limits, and the user's nonce/limit/slippage. The program derives all quote values; caller and keeper cannot supply `Q`, inventory capacity or risk capacity. The resulting-exposure skew makes a trade that reduces LP inventory more favorable than one that increases it; the directional half-spread, size impact and confidence buffer charge for execution risk. `Q` must remain positive and inside a configured oracle-deviation band. The user limit/slippage, market size/OI caps, isolated margin, LP equity and settlement checks all apply atomically. Fees are accounted separately. For a close, `s` is the actual reducing trade direction; the close does not consume opening OI headroom, but any amount owed to the user must be payable from settlement assets unless the full-close claim path is active. This is a proposed functional form, not a frozen curve; exact `κ`, `h_base`, `I`, `G`, caps and fixed-point scales require calibration and M6.0 approval.

Capacity is derived from funded assets rather than an arbitrary notional:

1. Read the actual collateral token balance from the market LP vault. Calculate conservative LP equity as actual assets less current conservative mark-to-market user/LP claims, settlement liabilities, accrued funding/fees and other booked obligations; do not count an uncollected negative-equity receivable as capital. A vault balance mismatch or negative equity disables new exposure.
2. Calculate `free_risk_budget = max(0, LP_equity − minimum_equity_floor − locked_settlement_reserve)`.
3. M6.0 defines a fixed, bounded, versioned stress vector from historical calibration and synthetic gap/outage-recovery, confidence, liquidation-slippage, bounded-funding and fee scenarios. For each scenario `i`, calculate conservatively rounded loss on resulting exposure `x'` as `L_i(x') = max(0, −x'·ΔP_i) + settlement_cost_i(|x'|)`, where scenario values are reviewed config, not caller input. `stress_loss(x') = max_i L_i(x')`. The program evaluates this bounded vector (and must pass its compute-budget gate); capacity is the largest proposed `q` for which `stress_loss(x − s·q) ≤ free_risk_budget`. If the fixed-vector compute or calibration cannot be validated, use a stricter reviewed on-chain notional cap or keep the market disabled; do not move the risk decision to the app or keeper.
4. Set executable opening capacity to the minimum of remaining per-side/gross OI limits, stress-loss capacity, remaining directional quote capital, user/market size limits and transaction/arithmetic limits. `C_available` is this remaining funded capacity, not expected deposits; `C_side` is the reviewed directional exposure limit. Reject the whole fill if any constraint fails; no partial fill is implied unless a separately specified instruction makes that explicit.
5. Derive locked settlement reserve as the maximum incremental positive net user payout plus bounded funding/fee/liquidation obligations over the same scenario set, above obligations already booked in LP liabilities, plus tested rounding/transaction buffers. Reserve funds remain in the LP vault but are excluded from free quote/risk budget. Recompute balances, liabilities, reserve and free budget after every fill, settlement, funding update, LP deposit/withdrawal and claim settlement. LP withdrawal is rejected if it breaches stress capacity, minimum equity or reserve; it is disabled during settlement pause, insolvency or bad debt.

The close/liquidation reserve is a dedicated LP cash floor separate from opening quote capacity. Do not count user collateral or insurance toward it. The stress set is a governance risk envelope, not a mathematical maximum: SOL price moves and outages have no defensible finite worst-case bound. If actual losses exceed that envelope, LP equity may be exhausted and bad debt may remain. If no capital level and OI cap can pass the approved stress tests, keep SOL-PERP disabled rather than lowering tests to fit. Insurance is a later, separately capped claims process; it is never liquidity for quotes or an automatic reserve top-up.

No numerical spread, shock, leverage, OI, reserve, confidence or outage limit is selected here. M6.0 must derive each from provider freshness/quality, funded test-vault balances, intended loss tolerance, model sensitivity, historical calibration plus tail scenarios, and reproducible stress/property tests. Historical maxima alone are not a worst-case guarantee. Insurance is never included in quote depth, free LP risk budget or reserve calculations.

## 5. Execution and lifecycle

### Execution model comparison and V1 recommendation

| Model                       | Liquidity and fills                                                                                                                                                         | Liquidation                                                                                                                                                                                                 | Capital and risk                                                                                                                            | V1 conclusion                                                                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bilateral quote-and-take    | Users/makers supply all quotes. A fill requires an opposing, sufficiently margined participant; there is no fill guarantee.                                                 | No guaranteed buyer when a trader becomes liquidatable; position can remain open indefinitely.                                                                                                              | Low protocol capital, but makers can be absent/concentrated and their isolated collateral may not absorb gaps.                              | Capital-efficient but too dependent on external maker activity for a reliable demo and exit path.                                                                       |
| Custom CLOB/matching crank  | Order visibility and price discovery improve, but the book only aggregates third-party liquidity. Matching cannot create depth or guarantee fills.                          | Still depends on bids at liquidation time; auction/keeper mechanisms add latency and complexity.                                                                                                            | Makers provide capital. On-chain priority, cancel races, account contention and MEV increase implementation cost without solving liquidity. | Defer; revisit if external maker participation is a product requirement.                                                                                                |
| TERPS-owned LP counterparty | A separately funded market vault supplies the opposite side within oracle, equity, inventory and OI limits. It can quote predictable bounded size but never unlimited size. | Close/liquidation reduces the existing paired claims; separate settlement assets must be available for positive user claims. No new buyer is required, but an unpaid claim must stop settlement atomically. | Highest explicit capital and adverse-selection risk. LP equity may be exhausted; insurance remains separate and capped.                     | **Recommended for V1 SOL-PERP**, limited to small devnet/test-collateral caps, because it provides a known counterparty and the best controlled close/liquidation path. |

Every model needs a real counterparty; an order book or keeper is only a matching/submission mechanism. For V1, each open/increase trades against the market's TERPS-owned LP vault. The program derives a deterministic quote from a fresh validated oracle index plus configured bounded spread and inventory adjustment. A user supplies side, size, limit price, maximum slippage and a monotonic client nonce. No standing order book is required. The LP takes equal/opposite market exposure and its equity, inventory and risk capacity are updated atomically with the isolated user position.

The LP can open or increase only when the observation is valid, the user and LP pass their checks, opening capital/capacity and minimum close/liquidation settlement reserve are sufficient, and all user/market/LP caps remain satisfied. Above those limits, during pause, or with insufficient LP capital, the instruction rejects with no-liquidity/risk status. This is a bounded quote, not an unconditional fill guarantee. Risk-reducing actions must also prove their settlement is payable. If TERPS cannot demonstrate the LP quote, capital and loss model, leave the V1 market disabled; do not silently substitute bilateral execution or a CLOB.

The recommendation and full comparison are recorded in [Decision 0012](decisions/0012-execution-liquidation-and-loss-policy.md). M6.0 must approve the quote function, LP capital sizing, inventory/side caps, separate opening and settlement reserves, and no-fill behavior before implementation. Numeric spreads, leverage, notional and reserve parameters require stress evidence and owner approval.

V1 uses one-way mode: one net position per trader/market; reduce/close before reversing direction. Open, increase, reduce and close are one-shot instructions with signed wallet intent, client nonce, limit and slippage bounds. Persistent GTC orders, public CLOB matching, third-party maker fallback and self-trade logic are out of V1 scope. A keeper/relayer cannot create user intent.

### Instructions

1. initialize_protocol: create versioned state and authorities.
2. register_market: create disabled market, oracle/risk config and vault authorities; no admin price write.
3. deposit_collateral: validate exact transfer delta and credit only the specified isolated position.
4. deposit_lp_capital: authorized devnet seeding transfers test collateral to the separate LP vault and updates LP equity; never credits user margin or insurance.
5. open_or_increase_position: validate signer/nonce, active status, fresh oracle, LP quote, limit/slippage, isolated initial margin, fees, user/market OI and LP capacity; atomically take the opposite exposure from the LP.
6. add_collateral: credit one position; may remain available while risk-increasing actions are paused if vault/token state is sound.
7. reduce_or_close_position: require a fresh valid oracle and user price bound; settle funding, realize PnL/fees, reduce user and paired LP exposure atomically, and pay from available LP assets. If positive net PnL remains unpaid, only a user-authorized full close or on-chain-eligible full liquidation in settlement/recovery reduce-only state may replace the residual with a `SettlementClaim`. Partial reductions are rejected if they would create an unpaid claim. A negative-equity receivable is recorded separately as impaired bad debt, never as an insurance claim.
8. settle_funding: update bounded market cumulative index; settle position deltas lazily on position changes/liquidation.
9. liquidate_position: keeper supplies candidate only; program verifies a fresh oracle, breach, conservative mark, size, penalty/reward and settlement state, then reduces/closes against the already-paired LP claim. Partial settlement is permitted only when payable; otherwise a full liquidation may close and record an unpaid positive claim or negative-equity bad-debt receivable. The keeper cannot choose the result or price.
10. pause_market / check_oracle_health: guardian or narrowly defined on-chain health condition persists a pause; a transaction that rejects cannot also persist a pause. Pause transition advances the intent epoch atomically. Resume requires the state-specific recovery gates; guardian cannot resume.
11. record_bad_debt: record an actual uncovered negative-equity receivable as impaired market bad debt and persistently halt new exposure. Positive `SettlementClaim` liabilities remain separately accounted claims. This instruction does not transfer or allocate insurance.
12. invalidate_trade_intents: advance the market intent epoch without reading a price, invalidating outstanding unexecuted intents; it cannot affect open positions.
13. finalize_insurance_claim_epoch: only after all positions are resolved and the market is paused, freeze the eligible claim set and calculate each claimant's fixed pro-rata allocation. Payout is bounded by actual uncommitted insurance vault tokens, remaining authorized per-market cap and total eligible claims. Claimants are paid directly; transaction order cannot alter their allocation. Any residual claim persists and blocks reopening. No insurance outflow is allowed while risk is active.

No collateral transfer may be split from its position update across transactions.

### Prices, PnL and accounting

Keep oracle/index price (external validated reference), execution price (actual LP fill) and mark price (risk valuation) separate. For each V1 fill, the program derives an LP quote from the fresh validated index, side, size, LP net exposure and bounded market spread/skew configuration. M6.0 must select and stress the exact deterministic quote equation; an LP operator or keeper may not supply an arbitrary price. The proposed risk mark is a conservative oracle/index value with adverse confidence adjustment for liquidation; exact mark convention is an M6.0 gate. Never use chart candles or keeper-supplied marks.

For signed base quantity q (positive long, negative short), entry E and mark M:

- unrealized_pnl_quote = q × (M − E) / base_scale
- notional_quote = abs(q) × M / base_scale
- equity_quote = isolated_collateral + pnl − funding_due − accrued_fees
- initial_margin = ceil(notional × IMR_bps / 10,000)
- maintenance_margin = ceil(notional × MMR_bps / 10,000)

These are semantic equations, not a selected numeric representation. M6.0 proves integer widths/scales for max price, size, notional, elapsed funding and every intermediate product. Use checked multiply/divide, signed-safe conversions and explicit rounding. Requirements round up; payouts/credits round down; debits round up. Define dust/residual handling. Apply confidence adversely (long lower, short higher) and reject a zero/negative conservative lower price. Shared vectors must compare Rust with future SDK behavior.

Settle funding before size changes. Same-side increases calculate weighted average entry safely. Reductions realize PnL only on reduced size and cannot flip side in one instruction. Fees use raw collateral units and bounded basis points. Fill events include position IDs, client nonce, side, size, LP execution price, oracle reference/time/confidence, fees, LP state/config version and market config version; never log secrets.

Each one-shot trade carries a signed client nonce, limit price, maximum slippage/deviation and minimum size. The program enforces these against its derived LP quote and validated index band. Persistent order expiry, cancel/fill races and third-party self-trades do not exist in V1. Enforce user notional, per-fill size, long/short/gross OI, LP directional inventory, minimum LP equity, reserved close/liquidation settlement assets and leverage on-chain. All counters update atomically and are invariant-tested. Numeric values require calibrated stress tests and owner approval.

## 6. Oracle architecture

### Candidate and provider gate

Pyth Pro/Lazer signed Solana-format updates are the **preferred SOL-PERP devnet candidate**, not an approved production oracle. Current official Pyth documentation lists the Pyth Pro program at the same address on Solana Devnet and Mainnet; Pyth Terminal lists Crypto.SOL/USD as feed ID 6 with three minimum publishers and real_time as its minimum channel. The official integration flow carries the signed update in the consumer transaction, includes Solana's Ed25519 verification instruction, and invokes the Pyth verifier with its configured storage/treasury accounts. The consumer must parse the verified payload and check the configured feed ID and timestamps. See [Decision 0011](decisions/0011-solana-oracle-design-evaluation.md).

This is deployment- and documentation-verified, **not end-to-end transaction-verified**: no Pyth Pro credentials were configured and no devnet transaction was submitted in this planning task. The signed feed is conditional on Pyth Pro API access, the current feed subscription/terms, and successful verification on devnet. M6.5 should implement and test the adapter locally using test-only data. A devnet consumer transaction may be attempted in M6.5 only with separate deployment approval; otherwise M6.8 must perform that test under its explicit devnet deployment gate. It must verify live feedUpdateTimestamp/minimum publisher/channel fields, submit a signed payload and confirm verifier acceptance, payload parsing, freshness, confidence and transaction cost. Until a successful devnet test is recorded, executable devnet markets remain disabled/read-only.

Pyth Core/Receiver is a distinct mode: its programs are also documented as deployed on Solana Devnet and it uses posted PriceUpdateV2 accounts. The current sponsored SOL/USD list only establishes sponsored persistent updates on Solana Mainnet. Do not confuse Core/Receiver accounts or feed IDs with Pyth Pro/Lazer's feed ID 6 or signed payload format. Do not silently switch modes if Pyth Pro access/test fails; a mode change requires review. Local-validator-only fake oracle is the deterministic test fallback, never a devnet or production price. An admin/test-published price is not a production substitute.

Every Pyth Pro price-consuming instruction checks on-chain:

- Expected Pyth Pro program, storage, treasury, system and instructions-sysvar accounts; native Ed25519 verification instruction and verifier CPI must refer to the same signed payload consumed by TERPS.
- Exact configured Pyth Pro feed ID (SOL/USD candidate is 6), feed pair/market mapping, expected channel and required publisher quality; caller cannot substitute a feed.
- Price generation time from feedUpdateTimestamp compared to transaction timestampUs and Solana Clock; reject carried-forward, stale or future observations beyond approved skew.
- Positive price, supported exponent, checked normalization, nonzero conservative lower bound, confidence/price limit and any configured second-source divergence check.
- Verification result and provider payload version. A valid signature attests to Pyth's signed report under its provider trust model; it does not prove execution-market depth or manipulation resistance.

If TERPS configures a second independent source, the program must validate both sources in the same instruction or use another cryptographically committed on-chain observation. An off-chain disagreement alert alone is not an on-chain divergence check. The pause guardian may pause on a monitored divergence but cannot set a price.

packages/oracle-validation monitors/normalizes and alerts; it cannot make a price valid. Keeper cannot pass arbitrary normalized prices.

### Failure and position-exit policy

| Oracle/market condition                                                         | Open/increase                                                           | Reduce/close                                                                                                                                               | Liquidation                                                                                                                                                                            | Safe actions and recovery                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh, valid, within confidence/divergence limits; LP has opening capacity      | Allowed only after margin, price-limit, exposure and LP solvency checks | Allowed only at a fresh derived LP quote within user limit and if resulting settlement is payable                                                          | Allowed only if program recomputes maintenance breach against the existing LP claim and the resulting settlement is solvent                                                            | Normal state; all actions remain atomic and program-validated                                                                                                                                                                |
| Stale, unavailable, malformed, wrong feed, future-dated or verification failure | Reject                                                                  | Reject; no last-good-price or user/admin/keeper price settlement                                                                                           | Suspend; never liquidate against stale data                                                                                                                                            | Permit isolated collateral top-up and read-only status if token/vault state is sound. A separate committed health-check can persist the pause and advance intent epoch. Keep position open/flagged; retry only on fresh data |
| Confidence exceeds cap or configured sources materially diverge                 | Reject                                                                  | Reject oracle-priced execution; do not select a favorable source silently                                                                                  | Suspend until validated recovery                                                                                                                                                       | A failed trade cannot persist the pause; health-check or guardian commits it. Off-chain divergence alert may cause guardian pause; on-chain multi-source rules apply if configured. Require fresh agreeing data              |
| Oracle valid but LP opening capacity is unavailable                             | Reject new/increased exposure                                           | Permit fresh-price reduction/close when payable; if the full-close claim path is active, only a full close may leave an explicit unpaid positive-PnL claim | Liquidate against the existing LP leg at a fresh price; if positive proceeds cannot be paid, only full liquidation may leave an explicit claim; unpaid losses become recorded bad debt | Permit top-up/read-only reconciliation. V1 has no standing orders. Insurance is not LP quote capacity                                                                                                                        |

### Oracle outage containment and recovery

There is no generally safe oracle-free close or partial close. Realizing PnL requires a settlement price; accepting a keeper/admin/user-selected price can transfer unbounded value to or from the LP. Deferring the amount leaves an unsettled claim and does not remove aggregate LP risk. A mutually agreed position novation could transfer the user-side claim to a consenting, fully collateralized trader without realizing PnL, but it transfers exposure rather than reducing market risk, requires a third-party mechanism excluded from V1, and is not treated as an exit. TERPS V1 must not add an emergency auction or stale-price settlement.

Oracle-independent containment is limited to: (a) add collateral to the affected isolated position when the token vault is healthy, (b) read status/reconcile, and (c) invalidate outstanding one-shot trade intents by advancing a market intent epoch. Every signed intent binds the current epoch, so a pause invalidates previously signed but unexecuted intents without iterating trader accounts. Intent invalidation does not close or reduce existing positions. Withdrawals and every price-dependent state transition remain disabled until recovery.

During an outage, open positions remain open and flagged. The last accepted price may be displayed only as stale context; it cannot be used for execution, margin/liquidation eligibility, PnL settlement or funding. Freeze funding at the last settled cumulative index and do not retroactively catch up after recovery; this avoids inventing a rate but creates funding/basis risk that M6.0 must stress. Liquidation is suspended, so a position may remain below maintenance while its loss grows. LP and insurance reserves are finite and cannot guarantee solvency through an unbounded outage or price gap. OI, leverage and LP caps therefore must be sized against an explicit outage/gap stress envelope, and the remaining tail risk must be disclosed. If no acceptable risk envelope is funded, the market must not open.

Recovery uses a four-stage on-chain state machine, not an off-chain health flag:

1. `oracle_paused`: a guardian may pause immediately; a permissionless stale-check may persist a pause when Solana Clock exceeds the last accepted update's configured age. Every pause transition advances the market intent epoch atomically. Invalid signatures/feed IDs fail closed; the guardian can pause on detected compromise/divergence but cannot publish a value. A rejected trade itself cannot persist the state change because transaction writes roll back.
2. `oracle_recovering`: a dedicated `OracleRecoveryState` records distinct, monotonically newer, provider-verified observations. Each must pass the same feed, channel/publisher, timestamp, confidence, divergence and normalization checks as a trade. Require an approved count and observation span before moving forward; values are unset until provider cadence, stale bounds and recovery simulations justify them.
3. `recovery_reduce_only`: new exposure stays blocked. Each open position must be individually refreshed using a current valid observation; `MarketAccounting` tracks open-position count, checks pending for the current recovery epoch and positions still below maintenance. User reductions/closes and on-chain liquidations use current valid prices. A full close/full liquidation may create a `SettlementClaim` for unpaid positive net PnL; partial reductions with an unpaid amount reject. An underwater position may be fully liquidated at the current price while its uncovered negative-equity receivable is recorded as bad debt and the market remains paused. Do not backdate liquidation to the outage start.
4. Resume `active` only through the approved multisig/config authority after the recovery observation rule passes, all open positions have been checked and any recovery liquidations are resolved, no unpaid claims/bad debt remain, token and liability accounting reconciles, LP equity and settlement reserve meet their derived floors, insurance meets its justified floor, and the current oracle observation is fresh/healthy. Guardian alone cannot resume. If any condition fails, remain reduce-only/paused. A market with bad debt is not eligible to resume merely because oracle data has returned.

A prolonged outage beyond an M6.0-derived tolerance, permanent feed retirement, verifier compromise, irreconcilable market accounting, unresolved bad debt or LP/insurance insolvency triggers `permanently_disabled` by the approved governance authority. This blocks new exposure permanently; it does not erase positions, collateral claims or bad debt. Existing positions remain unresolved until a valid oracle returns or a separately approved resolution process can settle them safely. Only an empty, fully reconciled market can transition from disabled to closed. No numeric outage duration is invented here; derive it from oracle service commitments, measured recovery latency, funded loss tolerance and stress results.

### Long-tail token pricing

A SOL/USD source does not price a meme-token/SOL market. Each token needs a market-specific on-chain verifiable feed from independent, sufficiently liquid sources, with source diversity, freshness/confidence rules and circuit breakers. TERPS must not be the sole oracle venue. Assess wash trading, thin liquidity, concentrated LPs, token authorities, taxes/hooks and pool migration. Only derive TWAP/robust aggregates after justified volume and windows; reject stale or zero-volume pools. If independent sources, depth and safe delivery are unavailable, the token remains research-only. CoinGecko and AI narratives are not oracles.

## 7. Margin and funding

Use isolated position equity:

- initial_margin_required = ceil(notional × IMR_bps / 10,000) + opening_fee_reserve
- maintenance_required = ceil(notional × MMR_bps / 10,000) + maintenance_buffer
- liquidatable = equity_after_funding_and_fees < maintenance_required

Require IMR_bps >= MMR_bps > 0; max leverage is bounded by floor(10,000 / IMR_bps) and a stricter market cap. The program computes eligibility. UI values are previews. Test equality boundaries, one-unit rounding, adverse confidence, liabilities and extremes.

Funding aligns perp exposure with an external/index reference; it is not an arbitrary admin knob and must not rely only on thin TERPS execution data. Candidate calculation for an interval is:

- premium = robust_TWAP((admissible_execution_price − validated_index_price) / validated_index_price)
- funding_rate = clamp(premium × configured_coefficient, −max_interval_rate, +max_interval_rate)
- cumulative_index_delta = validated_index_price × funding_rate
- funding_due_quote = signed_position_quantity × cumulative_index_delta / base_scale

Define positive funding_rate to mean longs pay shorts; positive signed long quantity therefore accrues a debit, while negative short quantity accrues a credit. Apply the inverse to a negative rate. The sample set needs a minimum count, time span, volume/depth and outlier/manipulation policy. If those conditions or oracle health fail, freeze funding at the last settled index; do not accrue a catch-up amount after an outage. The exact coefficient, windows, caps, cadence and empty-book behavior remain M6.0 decisions. This avoids inventing an outage rate but creates funding basis risk that must be modeled and disclosed.

Store signed cumulative funding per base unit. On each change/close/liquidation, settle checked product of position quantity and index delta using one documented payer/receiver sign. Bound elapsed time and catch-up; repeat cranks cannot accrue twice. Test funding cap, timestamp, premium window, empty book, rounding residual destination and pause policy. Do not iterate all positions in a market crank.

## 8. Liquidation, keeper and loss waterfall

### Position assumption and liquidation execution

The V1 market LP vault is the direct counterparty to user exposure. An opening long makes the LP economically short by the same size; an opening short makes it long. Reducing/closing nets that exposure against the same LP at a fresh oracle-anchored quote. A keeper is a permissionless observer/submitter, not the counterparty and not the decision-maker. Liquidation does not auction or transfer the user's contract to a keeper or third party: the program reduces/closes both sides of the existing LP/user contract atomically.

The liquidation instruction re-reads position and market state, settles bounded funding/fees, verifies a fresh signed Pyth observation, calculates conservative mark/equity/maintenance, and checks price bounds, size, penalty and settlement solvency. The LP is already the counterparty from the original fill: liquidation does not transfer the position to the keeper or require a newly willing trader. It atomically reduces or closes the user claim against the LP's existing opposite claim, decreasing both sides by the same quantity. Proposed policy is a bounded partial reduction to restore maintenance plus buffer; full reduction applies only at documented severe-deficit/min-lot thresholds. Numeric thresholds require M6.0 simulation. Reward is paid only after the transition succeeds, capped by collected penalty and available position collateral.

The LP must reserve settlement liquidity for bounded closes and liquidations separately from ordinary opening quote capacity. This reserve protects against paying positive user equity and bounded funding/penalty obligations; it is not a new counterparty or an order book. A liquidation that only realizes a user's loss does not require another trader to take the position. When a valid-price full close/liquidation cannot pay a positive user claim, enter or retain `settlement_paused`, close paired exposure only through the documented full-close path and create a visible `SettlementClaim` for the exact residual. Partial reductions with unpaid proceeds fail atomically. An uncovered negative-equity receivable is recorded separately as bad debt and persistently pauses new risk. A claim is not payment; any later insurance allocation is separately limited by actual funds and cap. Pause new/increasing exposure when settlement reserve or LP-equity floor is breached. There is no V1 third-party auction or assumed AMM fill.

Keeper uses a minimal fee-payer key only. It has no custody/admin/upgrade authority. It may read RPC and estimate candidates, but the program revalidates. Use subscriptions plus periodic reconciliation, re-read before send, simulate, bounded retry/backoff, slot checks and alerts. Keep separate from Telegram worker. Compromise can spam/withhold but cannot set a price or force invalid liquidation.

### Explicit loss waterfall, insurance claims and bad debt

Keep each isolated user position, market LP capital and same-market insurance in separate ledgers/vaults. Recommended priority is:

1. Apply only the affected position's own collateral to its realized loss, funding and fees. Never seize another position's collateral or use segregated user collateral to fund LP trading.
2. The market LP pays positive realized user PnL and absorbs realized counterparty losses from its actual equity. A trader's negative equity beyond isolated collateral is an uncollectible/impaired receivable against that isolated position; record it as market-specific bad debt, do not count it as an asset, and do not collect it from another position or market.
3. If a fully closed or liquidated position has positive net PnL that LP assets cannot pay, create a `SettlementClaim` for the exact amount at the fresh verified close/liquidation price. Pay any available LP amount and record the exact residual; full close removes price exposure but does not mean the claim is paid. The claim is a fixed unpaid liability with no further PnL or funding, its beneficiary is fixed at close, and it cannot be represented as paid without an actual token transfer. No stale-price or admin-priced claim may be created.
4. Insurance eligibility is deliberately narrow: only a finalized, positive net PnL `SettlementClaim` after LP assets have been applied may participate in that market's claim epoch. Insurance never covers open/unrealized PnL, negative-equity receivables, LP trading losses, segregated user collateral, keeper rewards, operating costs, quote capacity or another market.
5. Insurance accounting uses the dedicated vault's actual token balance less already committed payouts. At a paused epoch after all positions are resolved, if no unallocated eligible claims exist, do not create an epoch or transfer funds. Otherwise calculate `available = min(max(0, actual_balance − committed_payouts), max(0, market_payout_cap − cumulative_insurance_paid − committed_payouts), total_unallocated_eligible_claims)`. Freeze eligible amounts and allocations before any payout. In immutable claim-ID order, let `cumulative_claim_i` be the sum through claim `i`; allocate `floor(available × cumulative_claim_i / total_unallocated_eligible_claims) − floor(available × cumulative_claim_(i−1) / total_unallocated_eligible_claims)`. The allocations sum exactly to `available`; submission order and retries cannot change them. A claimant can collect only the frozen amount, paid directly from insurance. The cap can change only through a versioned authorized config action while paused and cannot alter a finalized epoch; an insurance deposit never increases LP quote capital.
6. Insurance is a finite claimant reserve, not guaranteed coverage or automatic trading/settlement capital. Zero balance or exhausted cap means zero allocation. Residual positive claims remain explicit unsecured LP/market liabilities; there is no automatic secondary payer and no promise of payment. Negative-equity receivables remain impaired LP bad debt. Do not mint, borrow, sweep another market, silently socialize, haircut unrelated positions or automatically invoke ADL. After any claim epoch or bad debt, new risk remains paused. Reopen only after claims and bad debt are actually resolved under an approved process, LP is separately funded to stress-derived floors, insurance meets its justified floor and authorized recovery passes.

This policy makes insurance a finite post-settlement claimant reserve, not a maker, LP rescue facility or unlimited settlement account. Delaying its distribution until all positions are resolved avoids first-come depletion but can delay claims during a prolonged oracle outage. A payout may be zero. M6.0 must approve the eligibility class, claim-epoch snapshot, ordered cumulative rounding, LP/user priority, account-count bounds, cap-change authority and claim lifecycle; tests must prove one liability cannot be paid twice. If the project instead wants insurance to reimburse LP losses, that is a different capital policy requiring a new ADR and separate solvency review.

Block new/increasing exposure on invalid/stale/divergent oracle, LP equity below its floor, opening capacity below its reviewed minimum, settlement reserve below its floor, insurance below its justified floor, vault/token mismatch, OI/accounting mismatch, unpaid claim/bad debt or guardian action. Distinguish temporary `oracle_paused`, `capacity_paused` and `settlement_paused` from persistent `insolvency_paused`; `permanently_disabled` is terminal for new exposure. Health checks must be on-chain-verifiable; a failed trade cannot persist state because Solana rolls it back. Guardian can pause but cannot publish a price, withdraw assets or resume alone. Recovery gates are state-specific as defined above. ADL/socialized loss remains outside V1 and requires a separate security/economic decision.

## 9. Exposure, administration and security

On-chain per-market/user limits include leverage, position/fill notional, directional and gross OI. Risk config changes are versioned, emitted and normally require a market pause. Market pause blocks new risk while preserving safe collateral top-up and read-only reconciliation where possible. V1 has no persistent orders to cancel; one-shot instructions either settle atomically or fail.

Separate config admin, pause guardian and upgrade authority. Guardian can pause only, not set prices, withdraw collateral, change limits or unpause alone. Devnet keys are controlled and segregated. Any real-market authority needs independently reviewed multisig/timelock, quorum, hardware custody, recovery/rotation and incident policy at M10. Upgrade authority should be offline/multisig-controlled for live use; upgrades need reviewed diffs, notice/delay, migration compatibility and incident procedures. No production deployment is in scope.

| Threat                                    | Controls and tests                                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Stale/wrong/replayed/weak oracle          | Owner, feed, timestamp, verification, confidence/exponent checks; replay and fail-closed tests                                          |
| Thin venue manipulation                   | Independent source/depth gates, confidence/divergence circuit breakers, fill bands, OI caps, adversarial liquidity simulations          |
| LP quote manipulation, sandwich or replay | Program-derived oracle-bounded LP quote, user limit/slippage, monotonic nonce, atomic state transition and transaction-reordering tests |
| Keeper withheld/compromised               | Permissionless instructions, program eligibility, minimal fee key, alternate keeper and duplicate tests                                 |
| Insurance depletion/default               | Per-market cap, bad-debt pause, conservation and insolvency stress tests                                                                |
| Admin/upgrade compromise                  | Role separation, pause-only guardian, governance gate, config invariants/events and key rotation                                        |
| Forged account/mint/token account         | PDA/owner/mint/program checks; substitution and alias tests                                                                             |
| Overflow/sign/rounding/funding replay     | Checked fixed-point math, proven bounds, monotonic indices, nonce state, property/golden tests                                          |
| CPI or token semantics                    | Classic SPL allowlist, no arbitrary CPI, validate all accounts, atomic CPI/state and failure tests                                      |
| RPC lag/fork/cache/duplicate              | Runtime checks, signature/slot reconciliation, idempotency and stale-cache tests                                                        |
| Pause abuse or inability to exit          | Explicit scope, outage policy, recovery/runbooks; no oracle means no safe price settlement                                              |

Solana does not use the EVM callback model, but CPI boundaries, malicious account combinations and state visible to another invoked program require equivalent care. Limit CPI to explicitly supported classic SPL Token instructions; do not accept arbitrary CPI targets or unchecked remaining_accounts. Validate all CPI accounts and update protocol state atomically with token movement. Solana runtime signatures prevent replay of the same transaction, but instruction-level retries still need monotonic client nonces so a newly signed duplicate intent cannot repeat an effect. Review sysvars, token interfaces, arithmetic, account growth/close semantics, rent, compute and transaction-size limits. Events support observability but accounts are authoritative. Anchor constraints do not replace independent security review.

## 10. Development and testing

### Local validator first

Before implementation, pin Rust, Solana/Agave, Anchor, Node/pnpm and oracle SDK versions. Isolate target/, .anchor/, validator ledger, keys and generated IDL. Local validator is deterministic and uses a fake oracle program under test-only IDs. It shares no keys or “live” labels with devnet.

Test layers:

1. Pure Rust tests for fixed-point math, PnL, IM/MM, funding, fee/rounding, weighted entry, exposure and errors.
2. Anchor local-validator integration for registry, test mint, separate user/LP/insurance vaults, deposits/withdrawals, LP quotes/fills, close, funding, liquidation and pause/recovery.
3. Property/model tests for bounds, nonnegative balances/size, OI consistency, asset/liability conservation, funding symmetry, nonce replay/idempotency and atomic failure.
4. Adversarial tests for wrong signer/PDA/mint/feed/program, aliasing, duplicate nonce, expired transaction, extremes, stale/future/zero/confidence-outlier/divergent prices, failed token CPI, pause races, duplicate keeper and RPC lag.
5. Scenarios for SOL gap, oracle outage, funding catch-up, shallow liquidity, LP settlement-liquidity exhaustion, partial/full liquidation, insurance exhaustion, bad debt and recovery.
6. Later M7 SDK conformance vectors; SDK must never relax on-chain rejection.
7. Local end-to-end wallet transaction construction/state checks with test wallet/mint and visibly fake local oracle.

Use reproducible Anchor build, Rust format/clippy/unit, Anchor tests, TypeScript checks and the repository's existing validation scripts once toolchain is pinned.

### Devnet gate

Only after local and review gates pass, deploy a separately configured program. Verify program ID/upgrade authority, market config, test mint/supply authority and exact oracle account/feed. Enable devnet SOL-PERP only if signed/verified provider data, freshness, verification and cost are proven. Otherwise deploy paused or run read-only UI/keeper health. Exercise fills, close/liquidation, pause/recovery and oracle/RPC outages with valueless collateral. Persistently label network and test mint. Never import production wallets/mints/funds. Devnet deployment does not authorize production or M10.

## 11. SDK and app integration

- **Program:** add protocol/ and Anchor tests after design freeze; program accounts/IDL define the interface.
- **Oracle validation:** planned packages/oracle-validation normalizes/monitors provider data but does not establish program validity.
- **Keeper:** planned apps/keeper is a separate process, minimal fee payer; computes candidates, simulates, submits permissionless instructions.
- **SDK:** planned packages/perps-sdk likely M7; IDL/PDA builders, decoders, unsigned instructions. Resolve packages/trading placeholder before adding a second SDK.
- **Web/Mini App:** unchanged in M6. M7 adds optional wallet, cluster/test-mint state, unsigned review and user signing. Wallet is unnecessary for research.
- **Worker:** M5 Telegram NLP/voice remains read-only; never host keeper or transaction authority.
- **Database:** preferences/history/cache/alerts only. Solana accounts remain canonical; caches carry slot/time/reconciliation status.
- **Existing domain, schemas, market-data, risk-engine, intelligence, telegram, and database packages remain app contracts.** No Anchor dependency on CoinGecko, Telegram, Next.js or AI. Research data is not an oracle.

## 12. SOL-PERP and market expansion

SOL-PERP is the only proposed executable M6 market, subject to devnet oracle and protocol gates.

Each future meme market needs written, objective admission evidence:

- Correct base/quote feed, on-chain verification, freshness/confidence policy, independent sources and dependable target-cluster delivery.
- Organic source depth/history relative to worst-case OI/liquidation size; TERPS is not the sole oracle venue; manipulation, wash trading, concentrated LPs, migration and token authorities reviewed.
- Verified token program/mint/decimals/transfer semantics; unsupported Token-2022 extensions rejected.
- Gap, source-loss/divergence, liquidity-removal and liquidation stress tests; caps/leverage based on evidence.
- Market-specific mark/funding/fees/IM/MM/OI/insurance bounds, independent pause and config version.
- No unresolved critical oracle, solvency, liquidation or security findings; explicit approval before enablement, even on devnet.

Without reliable oracle and exit depth the token remains research-only.

## 13. Responsive terminal boundary

The [TERPS design system](terps-design-system.md) already specifies mobile/Telegram, tablet and desktop layouts. M6 adds no UI. M7 applies it: persistent DEVNET and TEST COLLATERAL — NO REAL VALUE; wallet/network distinct from Telegram identity; chart and ticket side by side on desktop, bottom sheet/full-height panel on mobile; side/size/leverage/isolated collateral/price guard/fees/funding/liquidation estimate visible before signing. Show oracle source/age/confidence, keeper and pause status, and transaction reconciliation. Demo data/API responses never imply a real fill.

## 14. Blocking decisions for M6.0

1. V1 LP model approval: deterministic oracle-anchored quote, spread/inventory policy, LP equity and exposure caps, separate opening capacity and close/liquidation settlement reserve, quote availability and no-fill handling. Compare against bilateral quote-and-take and CLOB; if LP capital/solvency tests fail, defer execution.
2. Pyth Pro/Lazer SOL/USD feed ID 6 is documented for Devnet, but signed-payload transaction acceptance remains unverified. Confirm API access, exact verifier accounts, freshness/confidence/channel/publisher checks, compute/cost and outage/recovery. No executable devnet market before a passing transaction test.
3. Mark/liquidation valuation, confidence and execution deviation.
4. Test mint/program/authority/accounting and classic SPL scope.
5. Funding source/sign/window/cadence/cap, empty-book/outage behavior and residual rounding.
6. Partial/full liquidation/fill source/incentives and no-counterparty behavior.
7. Insurance cap/inflows, bad-debt resolution and exclusion/inclusion of ADL.
8. Numeric widths/scales/maxima for prices, size, notional, time gaps, account/compute limits.
9. PDA/ABI, position cardinality, order replay and upgrade/migration compatibility.
10. Devnet admin/guardian/upgrade key ownership and review gates.

No parameter is production-grade without verified provider data, bounded assumptions and independent review. See the [Milestone 6 implementation plan](milestone-6-implementation-plan.md).
