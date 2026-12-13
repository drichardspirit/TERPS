# TERPS

**Telegram-native research and deterministic risk analysis for Solana tokens.** TERPS combines CoinGecko Onchain market data with an explainable risk engine, then presents the research in a mobile-first terminal and Telegram workflow.

Prepared for the [Long Tail CoinGecko API Hackathon on Solana](https://superteam.fun/earn/hackathon/long-tail), Trading & Financial Markets track. TERPS is a research product today; its custom perpetuals protocol is not operational.

See the [submission-readiness checklist](docs/submission-readiness.md) and [three-minute demo walkthrough](docs/demo-walkthrough.md) for confirmed event requirements and the recording plan.

## What works today

- A responsive Next.js research terminal designed for Telegram Mini Apps and desktop browsers.
- A no-login public preview of three fixed synthetic cases. The preview never queries CoinGecko and does not present sample values as live markets.
- CoinGecko Onchain integration behind the research API. A direct Wrapped SOL lookup verified the provider adapter; the authenticated web route and hosted Telegram path have not been verified in production.
- Deterministic, versioned 0–100 risk reports with factor explanations, source timestamps, missing-data disclosure, and an uncertainty adjustment. AI does not calculate or change the score.
- A local offline demo with Ember, Wisp, and Pollen scenarios. These use invented IDs and illustrative values; the UI labels them synthetic and makes no market-data request.
- A shared Telegram assistant runtime for the local worker and Vercel webhook. The Vercel handler and Supabase-backed replay/consent behavior have local tests; the deployment and live Telegram path remain unverified. The local worker uses in-memory state and must remain single-process.
- A temporary keyless Telegram research mode: `AI_PROVIDER=none` performs rule-based token lookup and uses CoinGecko market data plus deterministic risk scoring. It makes no AI-provider calls and clearly labels AI interpretation as unavailable. AI can be re-enabled later with a configured provider key.

The Vercel route processes updates synchronously with a 60-second ceiling and uses Supabase Postgres for inbox/job state, replay protection, consent, rate limits and short token context. Migrations 0000–0003 were applied and schema-checked in the dedicated TERPS Supabase project, and real database operations were exercised there. Those checks do not establish a live Telegram interaction or production database connectivity. The public web preview can show only the fixed synthetic fixtures; live research remains behind verified Telegram authentication. Voice is offered only when a real transcription provider is configured; production never substitutes a mock.

## Demo screenshots

These screenshots show the offline Ember fixture. Its data and risk score are illustrative, not live market data or an on-chain assessment.

![TERPS Ember research dashboard on a mobile viewport; illustrative demo data](docs/screenshots/terps-research-mobile-ember.png)

![TERPS Ember research dashboard on desktop; illustrative demo data](docs/screenshots/terps-research-desktop-ember.png)

## How CoinGecko API is used

The server-side `CoinGeckoMarketDataProvider` uses the CoinGecko Onchain API's Solana network endpoints to search pools and resolve a Solana mint with its returned top pools. The app normalizes those responses into a provider-neutral research contract, preserves retrieval time and provenance, and passes supported evidence into the deterministic risk engine. Unknown or unsupported values stay unavailable rather than being estimated. Live market values are attributed in the UI as “Powered by CoinGecko API”; synthetic fixtures are explicitly labeled and are never attributed to CoinGecko.

Configure `COINGECKO_API_KEY` and `COINGECKO_API_PLAN=demo` or `pro` for live research. Keep the key server-side and never commit it. See [CoinGecko attribution guidance](https://brand.coingecko.com/resources/attribution-guide), [the market-data decision](docs/decisions/0006-coingecko-onchain-market-data.md), and [risk engine notes](docs/risk-engine.md).

## How Solana is used

TERPS accepts Solana mint addresses and requests token and pool data for CoinGecko's `solana` on-chain network. This is the current Solana integration; M0–M5 do not connect a wallet, read Solana RPC directly, sign transactions, or execute trades. The separate Rust/Anchor protocol workspace is an empty M6.1 development scaffold, not a working perpetuals market.

## Research and risk

The risk engine is deterministic and versioned as `longtail-deterministic-risk` v1. Higher scores mean higher risk. Its current data contract supports token-side liquidity reserves, a volume-to-reserve turnover proxy, and top-pool age. Holder concentration, authorities, token age, realized volatility, liquidity changes, and swap counts are unavailable and shown as such. The score is a research heuristic, not financial advice or a security audit.

The Telegram assistant can run in temporary keyless mode: token lookup is rule-based, market data comes from CoinGecko, and risk is deterministic; no AI narrative is generated. A provider-backed AI explanation can be enabled later with a server-side key. The browser research report does not yet offer free-form AI chat. The assistant has no tools, cannot alter the risk score, and cannot execute transactions. “Why did it move?” is limited to the current market snapshot; the current data contract does not provide a historical catalyst feed.

## Telegram text and voice

The bot handles private-chat text research and voice messages. Before voice is downloaded or sent for transcription, the user must approve that specific message. On the Vercel route, Supabase atomically consumes consent before Telegram file lookup and clears the file ID in the same transaction; the audio remains in Function memory only and is never persisted. Audio is limited to two minutes and 20 MB. OpenAI or Groq can provide structured analysis; Deepgram provides transcription. The Vercel endpoint is `/api/telegram/webhook`. A failed in-progress update is not automatically replayed after a possible provider side effect; the user may need to resend. The local Node worker continues to use process-local state and must remain single-replica.

See [development setup](docs/development.md) and [Decision 0010](docs/decisions/0010-telegram-nlp-and-voice.md) for environment settings, privacy behavior, and provider limitations.

## Architecture

- `apps/web`: Next.js Telegram Mini App, APIs, and Vercel webhook/maintenance Functions.
- `apps/worker`: optional local Node webhook server using the same assistant processor.
- `packages/telegram-assistant`: shared provider orchestration and consent-gated Telegram assistant.
- `packages/market-data`: CoinGecko adapter and explicitly illustrative local fixture provider.
- `packages/risk-engine`: deterministic score and explanations, independent of AI.
- `packages/intelligence`: provider-neutral research agent, analysis adapter, and speech adapters.
- `packages/telegram`, `packages/schemas`, and `packages/database`: Telegram verification/API, contracts, and session persistence.
- `protocol/`: Rust/Anchor local workspace scaffold. It has no financial instructions, accounts, executable markets, or deployed program.

## Local demo setup

Requirements: Node.js 22.12+, pnpm 10.32+. Docker is needed only if you are setting up local Postgres for Telegram authentication.

1. Install packages: `pnpm install`.
2. Copy `.env.example` to the repository root `.env` for database tooling and the worker, and to `apps/web/.env.local` for Next.js (`Copy-Item .env.example .env`; `Copy-Item .env.example apps/web/.env.local` in PowerShell). Both files are ignored by Git.
3. The synthetic preview works without a login. Set `LOCAL_AUTH_ENABLED=true` in `apps/web/.env.local` only if you also want to test the full local demo session. Never enable local authentication in a deployed environment.
4. Start the web app with `pnpm dev` and open `http://localhost:3000`.
5. Click **Explore synthetic demo**, then choose Ember, Wisp, or Pollen. The app displays a synthetic-data banner and uses a fixture-only endpoint; it does not call CoinGecko for the preview.

For a fresh environment, configure `DATABASE_URL`, Telegram credentials and CoinGecko credentials as described in the [development guide](docs/development.md). Migrations 0000–0003 have already been applied and verified in the dedicated TERPS Supabase project; do not reapply them there. A new database must be migrated before enabling the webhook. The hosted webhook also needs `TELEGRAM_BOT_ENABLED=true`, `TELEGRAM_WEBHOOK_SECRET`, `TERPS_MINI_APP_URL`, and a verified TLS CA configuration where required. Set `AI_PROVIDER=none` for the temporary keyless research mode; an AI key is optional. Deepgram is optional; without a real speech provider, voice is unavailable and Telegram audio is not downloaded. Keep all values in local `.env` or hosted secret storage.

Run the application checks with `pnpm validate`. This includes linting, formatting, type-checking, unit tests, architecture/migration checks, production builds, and Playwright browser tests. The Playwright tests use the production build; run `pnpm build` before invoking `pnpm test:e2e` by itself.

## Built during the hackathon

The research product milestones M0–M5 were implemented from 4–10 December 2026. The research dashboard and labeled synthetic scenarios were added on 5 December; Telegram NLP and consent-gated voice processing were added on 10 December. Later local work documents M6.0 and adds an incomplete M6.1 workspace scaffold; those changes are not published to the public M0–M5 baseline and do not represent an operational trading feature.

## Known limitations

- Live research through the web app requires verified Telegram authentication and a configured database, bot token, and CoinGecko API key. Local demo sessions intentionally use offline fixtures.
- The current risk contract lacks holder, authority, volatility, token-age, liquidity-change, and transaction-count evidence.
- The public Vercel homepage and health endpoint returned HTTP 200 during a low-volume smoke check. Authenticated live research, production database connectivity, webhook registration, and live Telegram interactions are still unverified. Supabase migrations and database operations were verified in the dedicated TERPS project; this is not production database verification. A live bot still requires hosted Telegram, database, and market-data configuration. AI is optional in the temporary keyless mode. Voice additionally requires a real speech provider; without it, the bot declines voice before download.
- The public preview and research walkthrough in the browser use fixed synthetic cases. The browser research report does not include free-form AI chat. Telegram AI explanations are disabled in the current keyless mode and require later provider setup.
- Watchlists, wallet connection, signing, positions, and trades are not implemented.
- M6.0 is an approved design freeze. M6.1 established the pinned Anchor/Rust workspace and generated `protocol/Cargo.lock`; formatting and the host Rust unit test passed. Strict Clippy still fails on five upstream Anchor macro `unexpected_cfgs` warnings. The pinned Anchor CLI build hit a `rustc` SIGBUS while compiling `solana-zk-sdk`; SBF build and local validator program loading remain unverified. The program is an inert scaffold: the custom protocol is not operational, and no devnet deployment, executable market or real collateral exists.

See the [roadmap](docs/roadmap.md), [application architecture](docs/architecture.md), [risk engine](docs/risk-engine.md), [design system](docs/terps-design-system.md), and [custom protocol status and design](docs/custom-perps-architecture.md).
