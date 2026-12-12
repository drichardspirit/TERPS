# Decision 0013: M6.1 Rust/Anchor workspace and local harness

**Status:** Accepted for M6.1 only. Later protocol implementation remains gated by separate approval.

## Context

M6.0 approved the custom TERPS protocol design in principle. M6.1 is authorized only to establish the Rust/Anchor workspace, local development environment, and reproducible program test infrastructure. It must not decide the financial rules, account ABI, market parameters, or executable-market behavior.

The existing product is a pnpm TypeScript monorepo. Anchor and Solana produce large Rust/SBF outputs and use Rust-specific package/build tooling; mixing those artifacts into the pnpm package graph would blur ownership and artifact boundaries.

## Decision

- Keep the protocol workspace under `protocol/` with its own Cargo workspace and Anchor configuration, outside `pnpm-workspace.yaml`.
- Pin Rust `1.95.0`, Solana CLI/test validator `4.1.2`, and Anchor CLI/framework `1.2.2`. Rust 1.95 is required by the locked Anchor CLI dependency graph (`cargo-platform 0.3.3` declares Rust 1.91 as its minimum); using the same host toolchain for the workspace avoids split compiler versions. The official Anchor v1.2.2 release documentation directs users to `otter-sec/anchor`; its immutable, signed v1.2.2 release tag resolves to commit `8d9d1488d9b8af41b266d7513eea2e668adf15a2`. Pin `anchor-lang` to that exact revision and version, and install the CLI from the same revision. Track the generated Cargo lockfile; ignore local binaries, IDLs, keypairs, ledgers, and validator logs.
- Use `solana-test-validator` explicitly for the M6.1 validator smoke test. Anchor 1.2.2 uses Surfpool by default, so the harness passes `--validator legacy` and avoids introducing Surfpool as another development dependency.
- Expose standalone root `protocol:*` commands through a small Node bridge. On Windows it runs the workspace in Ubuntu WSL; on Linux it invokes Make directly. Keep Rust checks separate from `pnpm validate` so M0–M5 checks remain usable without the Rust toolchain.
- Keep the program entrypoint empty. A public Anchor example program ID is used only to wire the local validator genesis test; it is not a chosen or deployable TERPS ID. The validator smoke test confirms the empty program account is executable and does not submit a transaction.

## Consequences

- The workspace declares format, Clippy, Rust unit, Anchor build, and local validator checks with pinned inputs. The pinned host workspace resolves, formats, compiles, and passes its local unit test. The documented strict Clippy target currently fails because Anchor 1.2.2's generated program macro emits five `unexpected_cfgs` warnings that `-D warnings` promotes to errors. Anchor CLI 1.2.2, SBF build, and validator program loading remain unverified, so the end-to-end M6.1 harness is incomplete.
- The harness tests toolchain integration and local program loading only. It does not validate financial behavior, oracle quality, solvency, settlement, security, or devnet compatibility.
- There are no accounts, instructions, mints, vaults, fake oracles, market parameters, SDK, keeper, or wallet dependencies in M6.1.
- M6.2 must review any program ID or ABI before adding state or instructions. This ADR does not authorize M6.2 or later work, devnet deployment, real collateral, or executable markets.

## References

- [M6 implementation plan](../milestone-6-implementation-plan.md)
- [Protocol workspace development guide](../../protocol/README.md)
- [Anchor toolchain and local development documentation](https://www.anchor-lang.com/docs/installation)
