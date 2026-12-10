# TERPS

Telegram-native Solana token research terminal. The product identity is TERPS, and workspace packages use the `@terps/*` namespace.

## Product direction

TERPS is building a custom Solana perpetuals protocol in Rust + Anchor. The protocol will be Terps-owned; no existing perpetual protocol will be used or forked as its core execution engine. The initial market is SOL-PERP on Solana devnet with valueless test collateral. Protocol implementation is deferred to M6. Milestones 0–5 deliver Telegram authentication, CoinGecko market intelligence, deterministic risk reports, synthetic research scenarios, natural-language Telegram research, and opt-in Telegram voice transcription. Wallet signing and trading are not implemented.

See the [milestone roadmap](docs/roadmap.md), [custom perpetuals architecture](docs/custom-perps-architecture.md), [TERPS design system](docs/terps-design-system.md), and [Decision 0008](docs/decisions/0008-custom-terps-perps-protocol.md).

## Milestone 4 TERPS research terminal

The app now uses TERPS branding and an evidence-first research dashboard. Local demo sessions offer three deterministic synthetic market scenarios (Ember, Wisp, and Pollen); their token/pool IDs are placeholders, every value is labeled illustrative, and the demo provider makes no live market request. Authenticated Telegram sessions continue to use CoinGecko market data. The workspace package names were migrated to `@terps/*`; the local Postgres identifiers, auth cookie name, provider environment variables, and M3 risk algorithm ID remain stable for compatibility. See [Decision 0009](docs/decisions/0009-terps-rebrand-and-demo-data.md).

## Milestone 1 foundation

The web app verifies Telegram Mini App `initData` on the server, creates opaque HttpOnly sessions, and rejects replayed authentication data using a PostgreSQL unique constraint. The browser UI never uses `initDataUnsafe` for identity. Run PostgreSQL and configure `DATABASE_URL` and `TELEGRAM_BOT_TOKEN` before testing Telegram sign-in.

For local UI work outside Telegram, set `LOCAL_AUTH_ENABLED=true` only in a development environment. This enters a clearly labeled demo session; it does not connect a wallet or represent a Telegram user. See [development setup](docs/development.md) and [auth decision](docs/decisions/0005-telegram-auth-and-sessions.md).

## Milestone 2 market intelligence

Authenticated users can look up Solana mint addresses, names, tickers, and supported Solscan/GeckoTerminal token links through the CoinGecko Onchain API. Results include provider-sourced market values and the most liquid returned pools; unknown values remain unavailable instead of being estimated. Local demo sessions use a clearly labeled static fixture and do not call the live provider. Configure `COINGECKO_API_KEY` and `COINGECKO_API_PLAN=demo` (or `pro`) for Telegram-authenticated research.

The M2 research contract still does not include holder/security data, AI explanations, voice transcription, or trading workflows. Milestone 5 adds a separate Telegram explanation layer; it cannot fill missing market-data fields or change the deterministic risk report.

## Milestone 3 deterministic risk

Token responses include a deterministic `longtail-deterministic-risk` v1 report. That versioned algorithm ID remains stable for API compatibility; it is not the product name. The scorer uses fixed weights, published thresholds, per-metric source/timestamp provenance, a 15-minute freshness window, and a documented uncertainty adjustment. The UI distinguishes provider-reported from illustrative demo evidence and lists missing signals. The current market contract only supports liquidity depth, a volume-to-reserve turnover proxy, and top-pool age; holder concentration, authorities, token age, realized volatility, liquidity changes, and swap counts remain unavailable. See [risk engine specification](docs/risk-engine.md) and [Decision 0007](docs/decisions/0007-deterministic-risk-engine.md).

## Foundation

The repository includes a Next.js Telegram Mini App shell, Telegram identity verification, durable auth sessions, a separate worker health service, provider boundaries, local Postgres configuration, CI, and validation scripts.

See [development setup](docs/development.md) and [architecture](docs/architecture.md) for details.
