# Milestone 6 implementation plan — Custom TERPS Anchor perpetuals

**Status:** M6.0 design freeze approved. M6.1 (Rust/Anchor workspace and local harness) is the only authorized implementation sub-phase; later sub-phases remain gated by explicit owner approval. M6 is local-validator first and, after separate approval, devnet/test-collateral only. Stop for owner review at each gate; no phase automatically authorizes the next. No real collateral, production deployment or live trading is included.

See [custom perpetuals protocol specification](custom-perps-architecture.md) and [Decision 0008](decisions/0008-custom-terps-perps-protocol.md). The provider assessment is [Decision 0011](decisions/0011-solana-oracle-design-evaluation.md).

## Goal and completion definition

Deliver a Terps-owned Rust + Anchor program for an isolated-margin SOL-PERP test market, with the program enforcing collateral, pricing, margin, funding, exposure, liquidation and loss accounting. Add only the support needed to validate protocol state: provider-neutral oracle health tooling and a separate keeper. The program must not depend on the Telegram/Next.js app, AI, CoinGecko or application database.

M6 is complete only when:

- Design gates and ABI are documented and approved before implementation.
- Local-validator deterministic tests cover all critical state transitions, arithmetic, invariants and adversarial cases.
- Oracle freshness, verification, confidence, divergence, pause and recovery behavior are enforced on-chain and tested.
- Market exposure, collateral conservation, funding and liquidation/insurance behavior satisfy explicit invariants under normal, boundary and insolvency scenarios.
- A devnet test market is enabled only if the configured provider-backed SOL feed and test mint are verified; otherwise protocol remains paused/read-only on devnet and that limitation is reported.
- Independent security review has no unresolved critical/high findings for the M6 devnet scope; all remaining findings/limitations are reported.
- Full TypeScript/app checks and all Rust/Anchor checks pass. Network cluster, test mint, upgrade/config authorities and operational runbooks are documented. No mainnet/live authorization is implied.

## Dependencies and boundaries

Required existing inputs: M0–M5 workspace, auth, app research/risk, architecture and design system. These remain intact. The existing package trading scaffold is not an SDK implementation and must be resolved before an SDK package is added.

| Workstream                     | Depends on                                                     | Result                                                        |
| ------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------- |
| Protocol Rust/Anchor workspace | M6.0 design freeze and pinned toolchain                        | Source of truth for protocol accounts/transitions             |
| Test oracle fixture            | Design of a narrow local test interface; test-only program IDs | Deterministic local tests; explicitly not a production oracle |
| Oracle provider validation     | Provider/cluster verification and security review              | On-chain adapter plus separate off-chain health monitoring    |
| Keeper                         | Stable on-chain instructions/IDL and RPC plan                  | Replaceable transaction submitter, not authority              |
| SDK                            | Stable IDL/account ABI; planned primarily for M7               | Account decoding and unsigned transaction construction        |
| Web/wallet trading UI          | M6 protocol interface; implementation starts in M7             | User-signed transaction flow and state display                |
| Database/worker/AI             | Existing M0–M5 boundaries                                      | Remain noncanonical and nonauthoritative                      |

No frontend, wallet transaction, Telegram command, AI, paper trading, or live trading feature is part of M6 implementation. The protocol can be tested without those systems.

## High-risk decisions required before code

M6.0 cannot exit until the product/security owner records decisions for:

1. Approve or reject the TERPS-owned LP. Freeze quote inputs/equation and curve, inventory sign, fees, LP equity/liability accounting, bounded on-chain stress vector or stricter cap, funded opening-capacity formula, incremental locked settlement reserve, deposit/withdrawal rules, compute/account bounds and atomic no-fill behavior.
2. Pyth Pro/Lazer is the documented Solana Devnet candidate (feed ID 6), but live API access and verifier acceptance remain untested. Confirm authorized feed access, signed payload fields, verifier accounts, compute/cost and the separately approved devnet test. No admin-published price.
3. Oracle outage/recovery policy: separate committed health-check/pause because failed Solana transactions roll back, exact freshness/confidence/divergence/LP/insurance/accounting triggers and intent-epoch invalidation, last-settled funding freeze/no catch-up, recovery observation count/span and every-position recheck, settlement-paused full-close/full-liquidation claim behavior, `T_outage` derived from funded stress/loss tolerance, and permanent-disable/replacement-oracle review. No price-free PnL exit or unverified fallback.
4. Mark price, adverse confidence adjustment, execution bands and liquidation valuation.
5. Test mint/token program and collateral conservation model.
6. Funding input, sign, sampling window, cadence, cap, freeze-on-outage behavior, empty-market policy and residual rounding.
7. Liquidation mode against the existing LP/user contract, partial/full rules, penalty/reward, full-close SettlementClaim behavior, retry and no-oracle policy.
8. Insurance eligibility restricted to finalized positive net PnL claims; distinguish unpaid claim liabilities from impaired negative-equity receivables; freeze claim epoch and deterministic pro-rata allocation/rounding; reconcile actual token balance; bound cumulative per-market payout cap; define claim-account limits/lifecycle, authorized cap changes, LP-loss exclusion, residual handling and bad-debt shutdown.
9. Integer scale/width bounds, maximum notional/price/size, account layout, compute and transaction-size limits; include OracleRecoveryState, SettlementClaim and recovery counters.
10. Devnet config/guardian/upgrade key custody, deployment operations and security-review checkpoints.

Recommended V1 model is a TERPS-owned, oracle-anchored, bounded LP counterparty with separate funded opening capital and a locked close/liquidation settlement reserve; it is not an unconditional fill guarantee. The program derives quotes from verified feed/config, price/confidence, side/size, LP exposure, actual vault balance, liabilities, OI, risk config and user nonce/limits. A fixed bounded stress vector and computed reserve determine capacity; quote parameters are not supplied by the keeper/app. Compare it to bilateral quote-and-take and custom CLOB under empty/shallow/stressed liquidity and liquidation scenarios. Require model/property and funded solvency evidence before enabling; the scenario envelope cannot bound every SOL gap. If model, capital or compute checks fail, leave execution disabled rather than relaxing assumptions or silently substituting another model.

## Sub-phases and acceptance gates

### M6.0 — Design freeze and security assumptions

**Dependencies:** approved Terps protocol direction and this planning package.

**Deliverables:** Decision records for execution/clearing and oracle choice; approved account/PDA and integer-unit schema; market config/state diagram; margin/funding/liquidation/insurance equations and limits; test collateral definition; threat model; local/devnet oracle availability evidence; toolchain/deployment key plan; list of explicit non-goals.

**Acceptance criteria:**

- All ten blocking decisions above are resolved or scoped so executable SOL-PERP remains disabled.
- Model comparison covers depth, actual counterparty, fill conditions, liquidation capacity, capital requirement and insolvency risk. LP and insurance are separate vaults; no “keeper fills it” assumption.
- LP quote inputs/equation, bounded risk-vector or stricter cap, LP equity/liability formula, separate incremental settlement reserve, funded-capacity derivation, withdrawal restrictions, no-fill rules and capital/liquidation stress-test protocol are owner/security-reviewed. No unsupported numerical limits are introduced, and historical moves are not represented as worst-case bounds. Execute local solvency/property tests before enabling any market.
- Oracle outage behavior is state-specific: no price-free close, all price-dependent actions reject without trusted current data, funding freezes at its last settled index with no catch-up, and safe top-up/read-only/intent invalidation are described. Document the atomicity fact that a rejected transaction cannot also persist a pause; a successful on-chain health-check or guardian pause advances the epoch. Recovery gates include unique observations, every-position recheck, fresh-price reduce-only exits, explicit full-close claims, and derived prolonged-outage/permanent-disable criteria. No unverified fallback is allowed.
- Insurance scope is only finalized positive net PnL SettlementClaims after LP payment. Define separate claim liability and impaired negative-equity receivable accounting, actual-vault/cumulative-cap limit, frozen transaction-order-independent pro-rata allocations, bounded claim set, direct claimant payment, no LP free-quote credit, and residual handling. Local tests must prove solvency, conservation, exhaustion and no duplicate/cross-market payment before activation.
- Market transition rules state objective oracle max-age/quality, LP equity/reserve, insurance, bad-debt, reconciliation and authority conditions for pause, reduce-only recovery, resume, permanent disable and closure. Define `T_outage` as the maximum modeled outage horizon that remains within funded stress/equity/reserve and owner loss-tolerance floors; if no finite defensible horizon exists, keep execution disabled. A permanently disabled identity cannot reopen; positions and claims are preserved until an approved resolution.
- Pyth Pro Devnet program/feed documentation is recorded, but executable market remains disabled until the M6.8 devnet signed-payload test passes (or an earlier test-only deployment is explicitly approved). If that gate fails, use local-only oracle fixtures and keep devnet read-only.
- Fixed-point bounds prove intermediate operations cannot overflow at configured caps; rounding and dust destinations are defined.
- Account authority graph, pause actions, config changes, upgrade and migration are reviewed.
- **Satisfied:** product owner approved the M6.0 design freeze before authorizing M6.1.

**Gate:** no code before owner approval of M6.0.

### M6.1 — Rust/Anchor workspace and reproducible local harness

**Dependencies:** M6.0 approval.

**Deliverables:** isolated Rust/Anchor workspace outside pnpm packages; pinned Rust/Solana/Anchor versions; inert program skeleton with a public local-only example ID; reproducible local validator test; root monorepo command bridge; ignore rules; local commands and generated-artifact policy. No fake oracle, test mint, financial state, or deployable market is part of M6.1. The accepted workspace decisions are in [Decision 0013](decisions/0013-m61-rust-anchor-local-harness.md).

**Acceptance criteria:**

- Clean checkout with the documented pinned toolchain can run Rust formatting, Clippy, unit tests, Anchor SBF build, and a local validator smoke test using documented commands.
- No local secrets, keypairs, ledgers, target directories or generated artifacts enter version control.
- The program has no instructions, accounts, financial calculations, token handling, oracle behavior, or trading state; the local validator test only confirms the inert program is loaded and executable.
- Existing pnpm validation remains independent and passing; Rust format, Clippy, unit tests, SBF build, and validator smoke test pass.
- No wallet, fake oracle, test mint, UI, keeper deployment, live provider assumption, or production key is added.

**Execution status — 2026-12-10: incomplete (historical).** Rust formatting, Cargo manifest metadata, Solana CLI version verification, and local validator RPC health passed. Program compilation, Clippy, unit tests, Anchor SBF build, and TERPS-program loading were not verified. The pinned Anchor CLI `1.2.2` source build failed with `rustc interrupted by SIGBUS` while compiling `solana-zk-sdk`; the first attempt also showed WSL `/tmp` is read-only. Rust `1.89.0` was rejected by the locked `cargo-platform 0.3.3` MSRV, so the workspace pin was moved to Rust `1.95.0`. Offline lock generation was blocked because the registry cache lacked `anchor-lang 1.2.2`, and the cached Git-tag resolution could not select its yanked `serde 1.0.229`. GitHub DNS was unavailable during the pinned CLI retry, so no more network retries were made. The Docker CLI existed but the daemon was not running, so the official Anchor image was unavailable. At that time no Cargo lockfile had been generated. The existing `pnpm validate` passed lint, formatting, typecheck, 169 unit tests, architecture/migration checks, and production builds; 4 of 6 E2E tests passed and 2 failed with `ENOSPC` while writing Playwright traces.

**Execution status — 2026-12-12: still incomplete.** Read-only provenance review confirmed that the official Anchor v1.2.2 release documentation directs users to `otter-sec/anchor`; the audited dependency source was therefore retained and `anchor-lang` is now pinned to immutable commit `8d9d1488d9b8af41b266d7513eea2e668adf15a2` with version constraint `=1.2.2`. `protocol/Cargo.lock` was generated from that source; `cargo metadata --locked --format-version 1 --no-deps` passed and left the lockfile hash unchanged. `cargo fmt --all -- --check` passed, and `cargo test --locked --workspace` compiled the inert program and passed its one unit test. Non-strict `cargo clippy --locked --workspace --all-targets` passed with five upstream Anchor macro `unexpected_cfgs` warnings; the documented strict `make lint` target fails because `-D warnings` promotes those warnings to errors. No lint suppression was added. The complete `pnpm run validate` passed lint, formatting, TypeScript checks, all 194 unit tests, architecture and migration checks, web and worker production builds, and all 7 E2E tests. Anchor CLI 1.2.2, SBF build, and validator program-loading smoke test remain unverified; the installed CLI is 0.32.1 and was not used. This does not satisfy M6.1 acceptance or establish protocol functionality.

### M6.2 — Program state, market registry, authorities and test collateral

**Dependencies:** M6.1.

**Deliverables:** versioned ProtocolState/MarketRegistry/Market/OracleRecoveryState accounts; reviewed PDA derivation; a core market lifecycle mode plus independent pause-reason flags; MarketAccounting recovery/position/claim counters; SettlementClaim lifecycle; separated config/guardian roles; classic SPL user collateral, funded LP capital and per-market insurance vault/state; test deposits/withdrawals and pause controls.

**Acceptance criteria:**

- Invalid signer, authority, PDA/bump, market ID, mint, token program, vault, account alias and unsupported status all reject.
- Deposits credit exact observed token delta; unsupported fee-on-transfer behavior is rejected.
- Isolated collateral records cannot be cross-used; vault and liability accounting reconcile.
- Unauthorized config, guardian, withdrawal and unpause attempts fail; overlapping pause reasons cannot overwrite each other; pause scope, intent epoch and safe actions match the documented policy.
- Unit, integration and property tests cover creation, version increments, bounds and replay.

### M6.3 — Integer math, position model, margin and exposure

**Dependencies:** M6.2; approved scales and caps.

**Deliverables:** reviewed fixed-point primitives; position/trader state; initial and maintenance margin checks; entry-price/PnL logic; fee handling; per-user/per-market OI, leverage and notional limits; shared golden vectors.

**Acceptance criteria:**

- No floating point or unchecked financial arithmetic is used on-chain.
- Maximum input bounds and intermediates are proven; overflow, divide-by-zero, sign and invalid conversion return errors.
- Long/short PnL, weighted entry, partial reduction, collateral addition/withdrawal, fee and rounding boundary vectors pass.
- Initial/maintenance checks are deterministic, with exact equality semantics and adverse oracle-confidence treatment documented.
- OI counters equal reconstructed position totals through property tests; no position flip or cross-margin behavior occurs accidentally.

### M6.4 — Execution and atomic clearing

**Dependencies:** M6.3; execution design approved in M6.0.

**Deliverables:** approved LPState/vault and bounded quote instructions; LP capacity reservation; open/increase/reduce/close lifecycle; price/slippage/nonce checks; events and accounting reconciliation. V1 has no public CLOB or standing-order book.

**Acceptance criteria:**

- Every opening/increasing fill names the market LP as counterparty and checks user margin, LP capital, inventory/OI and opening capacity. Reduce/close updates existing bilateral claims; it does not seek a new counterparty, but any payout must be available and settlement must pass.
- User position, paired LP exposure, collateral settlement, fee, nonce and OI update atomically. No keeper assumes a liquidated position.
- The approved quote function derives `Q` from verified feed/config, price/confidence, direction/size, resulting LP inventory, actual vault assets/liabilities, versioned risk inputs and user limits. Its direction signs, positive/deviation bounds, size/confidence widening, inventory skew, bounded stress-loss vector, funded opening cap, incremental locked settlement reserve and withdrawal floor have property/invariant tests, including compute-limit failure.
- A normal close pays only from LP assets. If positive PnL is underfunded, only a full close/full liquidation in settlement/recovery reduce-only can remove paired exposure and create a fixed-price `SettlementClaim`; partial reductions that leave unpaid claims fail atomically. Underwater liquidation separately records impaired negative-equity receivables as bad debt.
- User limit price, oracle deviation, max slippage, size, duplicate nonce and partial reduction behavior have tests.
- Failed CPI or failed validation leaves every account and token balance unchanged.
- No synthetic/virtual fill is possible; over-cap or underfunded LP returns explicit no-liquidity and cannot draw from insurance as market-making capital.

### M6.5 — Oracle adapter, freshness and circuit breakers

**Dependencies:** M6.0 provider evidence; M6.3 fixed-point normalization; M6.4 LP quote guard.

**Deliverables:** provider-specific on-chain validation adapter; off-chain oracle-validation module/monitor; Pyth Pro/Lazer candidate feed ID 6 config; freshness/confidence/divergence rules; status transitions and recovery runbook.

**Acceptance criteria:**

- On-chain code verifies the configured Pyth Pro program/accounts, Ed25519 instruction and verifier CPI over the same signed payload, exact feed ID, pair, channel/publisher requirements, feedUpdateTimestamp/timestampUs, price/exponent, confidence and normalization bounds.
- Stale, future, invalid, weakly verified, wrong-feed, divergent and zero/negative prices fail closed.
- Price actions fail closed on stale/invalid oracle. A failed transaction cannot persist a market pause; a committed health-check may persist only stale status, authenticated exact-feed quality failure, actual balance-floor or ledger mismatch. Wrong-feed/unauthenticated payloads cannot persist a permissionless pause. Guardian pause advances intent epoch. Isolated top-up and read-only behavior match policy. V1 has no standing orders to cancel.
- Resume requires fresh valid observations and approved recovery; no admin or keeper price override exists.
- Outage pause advances the market intent epoch; open/increase/reduce/close/liquidate/funding settlement reject without a valid price. Top-up/read-only/intent invalidation remain safe.
- Recovery requires unique fresh signed observations, configured count/span, per-position refresh counters, and current-price liquidation without backdating; new risk stays disabled through recovery_reduce_only.
- Local fake oracle tests cannot be mistaken for devnet/provider tests. Local tests prove payload parsing and malformed/stale/carried-forward/wrong-feed/future/low-quality rejection, but not feed/API/verifier availability. Keep devnet read-only until M6.8's separately approved signed-payload transaction succeeds.

### M6.6 — Funding, liquidation, insurance and loss handling

**Dependencies:** M6.3–M6.5; execution model and solvency policy.

**Deliverables:** cumulative funding index/crank; bounded settlement; on-chain eligibility; approved partial/full liquidation flow; capped incentive; insurance flow and residual bad-debt/pause accounting.

**Acceptance criteria:**

- Funding sign convention, cap, interval, time bounds, outage behavior and payer/receiver symmetry pass unit, golden and property tests.
- Liquidation eligibility is computed on-chain from fresh validated data; keeper cannot force a healthy position liquidated.
- The program closes/reduces against its existing LP counterparty; liquidation never depends on a new buyer or keeper takeover. Settlement cash shortfall blocks new exposure and enters `settlement_paused`; only fresh-price full close/full liquidation can leave a visible positive-PnL claim. Partial unpaid settlement fails atomically.
- During oracle outage liquidation is suspended. After valid recovery data, a full eligible liquidation may close exposure and create an explicit unpaid claim if LP assets are insufficient; partial liquidation cannot leave an unpaid claim.
- Partial/full liquidation behavior, min-lot boundaries, gap losses, reserve exhaustion and no-capacity outcome are tested.
- Reward/penalty cannot exceed configured or collateral-backed amount and are paid only after successful transition.
- Insurance covers only finalized positive net PnL SettlementClaims after LP assets, with frozen deterministic pro-rata allocation bounded by the reconciled actual insurance token balance, committed payouts, cumulative market cap and eligible claim total. Test integer allocation/rounding and account-list bounds. Negative-equity receivables are separate bad debt and are not insurance-eligible. Insurance cannot reimburse LP losses, count a claim twice or credit LP opening capacity. Residual liabilities/debt persistently pause new exposure; no cross-market sweep/mint/implicit ADL occurs.
- Conservation, solvency and bad-debt scenarios pass across losses, rounding and token CPI failures.

### M6.7 — Independent adversarial, invariant and operations review

**Dependencies:** complete M6.1–M6.6 local implementation.

**Deliverables:** full property/model tests; adversarial transaction suites; threat model update; independent security review and remediation log; keeper local runbook and metrics; RPC/oracle outage and recovery drills.

**Acceptance criteria:**

- Test suite covers arithmetic properties, token conservation, LP/user exposure accounting, replay/idempotency, fill atomicity, pause policy, oracle adversarial cases, liquidations and insurance exhaustion.
- Oracle failure matrix proves open, increase, reduce, close and liquidation behavior separately for stale, unavailable, divergent, low-confidence and invalid-signed data; only isolated top-up/read-only actions remain safe. Separate LP-capacity cases distinguish unavailable entry quotes from exits that cannot be paid.
- Prolonged outage simulations prove stale marks are display-only, funding does not retroactively accrue, open positions/liquidations remain exposed, intent epochs prevent stale submissions, and permanent-disable does not erase claims.
- Recovery/resume tests prove every open position was refreshed, all recovery liquidations are resolved, unpaid claims/bad debt are zero, LP/insurance floors are met, the ledger reconciles, and guardian-only resume fails. Permanent disable blocks new risk without erasing positions/claims and cannot transition back to active under that market identity.
- A second keeper can replace the primary; keeper outage cannot corrupt or authorize protocol state.
- No unresolved critical/high security finding remains in the proposed M6 scope; any medium/low findings are documented with owner and disposition.
- Full app and protocol validation succeeds from a clean checkout. Validation includes repository lint/format/typecheck/tests/architecture/build/E2E plus Rust format/clippy/unit and Anchor local-validator suites.
- No hidden dependency on production services, live prices, Telegram, AI or CoinGecko exists for protocol correctness.

### M6.8 — Devnet test deployment and demo gate

**Dependencies:** M6.7 acceptance, explicit devnet deployment approval and verified provider/test-mint setup.

**Deliverables:** devnet program deployment; address/config manifest; test-mint and provider verification record; read-only/keeper operational dashboard; devnet smoke tests; labeled demo and rollback/disable runbook.

**Acceptance criteria:**

- Program ID, binary/version, upgrade authority, config/guardian, market status and test-mint supply authority are independently checked.
- Only test collateral is used. No real mint, mainnet account or production credential is present.
- Under the explicit devnet deployment approval, first submit a test-only Pyth Pro/Lazer signed SOL/USD payload to the verifier and confirm feed/API access, freshness/quality, compute and transaction costs. Prove tampered, wrong-feed, stale, carried-forward, future, wrong-channel and low-quality payloads reject. Enable executable SOL-PERP only if these checks and LP solvency/liquidation gates pass; otherwise remain paused/read-only.
- Demonstrate test-collateral LP funding, a quote within stress-derived opening capacity, reduce/close/liquidation against the existing LP claim, opening-cap rejection, a fresh-price full close recorded as unpaid SettlementClaim, pro-rata bounded insurance allocation, oracle-outage intent invalidation/top-up, recovery_reduce_only and no-backdating with explicit devnet/test labels.
- On-chain transaction and UI state reconcile by signature/slot. Failure modes are shown accurately.
- Final M6 report documents exact commands/results, code review, deployment limits and remaining risks. Stop for owner approval before M7.

## Validation and artifact policy

The repository retains the existing pnpm scripts for lint, format, typecheck, tests, architecture/migration checks, build and E2E. M6.1 adds separate root `protocol:*` scripts that bridge into the pinned Rust/Anchor workspace without adding it to the pnpm package graph. Generated IDL and build output are reproducible build products, reviewed as needed, and never confused with handwritten source.

M6.1 validation runs the existing full `pnpm validate` suite and `pnpm protocol:validate`. This harness validation does not establish financial correctness, oracle availability, solvency, devnet compatibility, or production safety.

## Risks and explicit non-goals

Highest risks are unresolved matching/liquidation liquidity, a provider feed unavailable on the intended cluster, solvency under unmatched loss, funding manipulation, numeric bounds, upgrade/config key compromise and an oracle outage that prevents safe exit. A devnet program and fake local oracle do not establish production safety. The existing research risk score is separate from protocol margin; AI never calculates risk or authorizes execution.

M6 does not include app trading UI/wallet integration (M7), real collateral, mainnet, production oracle claims, live execution, meme markets by default, protocol fork/integration, AI trade actions, or autonomous server signing. M10 remains a separately approved security gate.
