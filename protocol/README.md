# TERPS protocol workspace — M6.1

This directory is the isolated Rust/Anchor workspace for the TERPS-owned Solana protocol. It stays outside the pnpm workspace so Rust tooling and generated Solana artifacts do not affect M0–M5 application packages.

## Scope and safety

M6.1 establishes the toolchain, build, lint, unit-test, and local-validator harness. The Anchor program is an inert skeleton: it has no instructions, accounts, oracle adapter, market, token handling, or financial logic. Its declared program ID is a public example placeholder for local harness wiring, not a selected or deployable TERPS ID. The validator test loads only this empty program into a local validator and checks that its account is executable.

All Anchor commands are pinned to `localnet`. The supported validator test uses `solana-test-validator` through `anchor test --validator legacy`; it skips transaction deployment and has no devnet/mainnet command in the validation targets. No wallet or collateral is required by the smoke test. Do not interpret this workspace as enabling a market or trading.

M6.1 deliberately does not choose account layouts, seeds, numerical parameters, or a final program ID. Those remain review gates for later authorized work.

## Toolchain

| Tool                        | Pin                           | Purpose                                                                                                                  |
| --------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Rust                        | `1.95.0`                      | Host formatting, linting, and tests; pinned in `rust-toolchain.toml`.                                                    |
| Solana CLI / test validator | `4.1.2`                       | Local validator and SBF build toolchain; pinned in `Anchor.toml`.                                                        |
| Anchor CLI and framework    | `1.2.2`                       | CLI is pinned in `Anchor.toml`; `anchor-lang` uses the official release source at an immutable revision in `Cargo.toml`. |
| Node.js / pnpm              | Existing monorepo requirement | Root command bridge only; the validator smoke test uses Bash and curl.                                                   |

Anchor's Windows installation guide requires WSL. Install Rustup in Ubuntu WSL using the [official Rust instructions](https://www.rust-lang.org/tools/install), then install the pinned toolchain:

```bash
rustup toolchain install 1.95.0 --profile minimal --component rustfmt --component clippy
rustup toolchain link terps-rust-1.95.0 "$HOME/.rustup/toolchains/1.95.0-$(rustup show host)"
bash -c "$(curl -fsSL https://release.anza.xyz/v4.1.2/install)"
cargo +1.95.0 install --git https://github.com/otter-sec/anchor --rev 8d9d1488d9b8af41b266d7513eea2e668adf15a2 anchor-cli --locked
```

### Anchor source provenance

The `otter-sec/anchor` URL is the official Anchor source used by the v1.2.2 release documentation; it is not a TERPS dependency on another perpetuals protocol. Anchor's official [v1.2.2 installation instructions](https://www.anchor-lang.com/docs/updates/release-notes/1-2-2) point to this repository. GitHub marks the v1.2.2 release immutable and its tag as signed; that tag resolves to commit `8d9d1488d9b8af41b266d7513eea2e668adf15a2`. TERPS pins both the framework dependency and the CLI install command to that commit. The historical `coral-xyz/anchor` path should not be substituted without a separate compatibility review.

Verify with `rustc --version`, `solana --version`, and `anchor --version`. Rust 1.95.0 is pinned because the locked Anchor CLI v1.2.2 dependency graph includes `cargo-platform 0.3.3`, which rejects Rust versions below 1.91; using the same pin for the program workspace avoids multiple host compilers. This differs from the Rust 1.89 compatibility documented for Anchor's LiteSVM templates, which M6.1 does not use. Anchor v1.2.2 defaults to Surfpool for `anchor test`; TERPS explicitly selects the legacy Solana test validator so the test backend is the validator required by this milestone. The local test requires the Solana 4.x validator/tooling compatible with the configured SBPF v3 build.

References: [Anchor installation](https://www.anchor-lang.com/docs/installation), [Anchor v1.2.2 release notes](https://www.anchor-lang.com/docs/updates/release-notes/1-2-2), [Anchor local development](https://www.anchor-lang.com/docs/quickstart/local), and [Anchor CLI reference](https://www.anchor-lang.com/docs/references/cli).

## Commands

Run these from the monorepo root in PowerShell; the root Node bridge invokes the matching Ubuntu WSL workspace on Windows. On Linux, it runs the protocol Makefile directly.

| Command                          | Validation                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm protocol:fmt`              | Rust formatting check.                                                                                             |
| `pnpm protocol:lint`             | Clippy for all workspace targets with warnings denied.                                                             |
| `pnpm protocol:unit-test`        | Rust workspace unit tests.                                                                                         |
| `pnpm protocol:build`            | Anchor SBF build and local IDL generation.                                                                         |
| `pnpm protocol:validator-health` | Solana test-validator startup and RPC health only.                                                                 |
| `pnpm protocol:validator-test`   | Starts a fresh local validator, loads the empty program at genesis, and checks its executable account through RPC. |
| `pnpm protocol:validate`         | Runs all protocol checks above.                                                                                    |
| `pnpm validate`                  | Existing M0–M5 monorepo validation; remains separate from Rust validation.                                         |

The local validator stores its ledger under the ignored `protocol/.anchor/local-ledger`. Anchor build output, keypairs, generated IDL, and binaries are under ignored `protocol/target`. Cargo's `Cargo.lock` is source-controlled to pin the Rust dependency graph.

## Boundaries

- The program is the future protocol authority; the Next.js app, Telegram worker, AI, CoinGecko, and Postgres are not imported here.
- The TypeScript SDK, oracle validation service, and keeper remain separate planned components. This workspace adds none of them.
- The local validator harness is not evidence of oracle availability, market solvency, security, or devnet compatibility.
- A green M6.1 validation does not authorize M6.2, devnet deployment, real collateral, or executable markets.
