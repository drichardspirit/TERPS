# TERPS · Solana research and paper trading

TERPS helps Solana traders investigate a token in Telegram, see how much evidence supports its risk score, and practice position sizing with virtual USDC. CoinGecko provides market data. Fixed rules determine risk and leverage limits. The optional AI assistant explains observations without controlling scores or orders.

[Open TERPS in Telegram](https://t.me/theterpsbot) · [Try a sample report](https://terps-six.vercel.app/) · [Paper trading rules](docs/paper-sandbox.md)

## Try it in Telegram

1. Open the bot, send `/start`, then paste a Solana mint. Try wrapped SOL with `So11111111111111111111111111111111111111112`.
2. Tap **Open TERPS research**. Switch between 24H and 7D, inspect hourly prices, then expand **View risk factors**. Check evidence coverage before interpreting the score.
3. Tap **Paper Perps**. The sandbox uses SOL/USD regardless of the token you researched. Start with 10,000 virtual USDC, choose long or short, set margin and leverage, then preview the fees and estimated liquidation price.
4. Confirm a simulated order only if the terms still match. If the reference price changes, refresh and preview again. Open positions can be closed with a fresh mark. Review the resulting entry in **Recent history**.

No deposits, wallet signatures or real orders. The public browser preview uses three synthetic markets. Live research and saved paper portfolios require a verified Telegram session.

## Demo screenshots

These screenshots show the offline Ember fixture. Its data and risk score are illustrative, not live market data or an on-chain assessment.

![TERPS Ember research dashboard on a mobile viewport; illustrative demo data](docs/screenshots/terps-research-mobile-ember.png)

![TERPS Ember research dashboard on desktop; illustrative demo data](docs/screenshots/terps-research-desktop-ember.png)

## How CoinGecko API is used

The server-side `CoinGeckoMarketDataProvider` uses the CoinGecko Onchain API's Solana network endpoints to search pools and resolve a Solana mint with its returned top pools. The app normalizes those responses into a provider-neutral research contract, preserves retrieval time and provenance, and passes supported evidence into the deterministic risk engine. Unknown or unsupported values stay unavailable rather than being estimated. Live market values are attributed in the UI as “Powered by CoinGecko API”; synthetic fixtures are explicitly labeled and are never attributed to CoinGecko.

The chart uses hourly USD closes from the token OHLCV endpoint. Missing intervals remain gaps. SOL-PERP uses the timestamped SOL/USD simple price for simulated marks and wrapped SOL pool data for risk. A mark older than two minutes pauses settlement. Critical risk or missing risk evidence blocks new positions.

Configure `COINGECKO_API_KEY` and `COINGECKO_API_PLAN=demo` or `pro` for live research. Keep the key server-side and never commit it. See [CoinGecko attribution guidance](https://brand.coingecko.com/resources/attribution-guide), [the market-data decision](docs/decisions/0006-coingecko-onchain-market-data.md), and [risk engine notes](docs/risk-engine.md).

## How Solana is used

TERPS accepts Solana mint addresses and requests token and pool data for CoinGecko's `solana` on-chain network. The sandbox simulates positions in Postgres. The separate Rust/Anchor workspace is an inert scaffold with no deployed market.

## Research and risk

The risk engine is deterministic and versioned as `longtail-deterministic-risk` v1. Higher scores mean higher risk. Its current data contract supports token-side liquidity reserves, a volume-to-reserve turnover proxy, and top-pool age. Holder concentration, authorities, token age, realized volatility, liquidity changes, and swap counts are unavailable and shown as such. The score is a research heuristic, not financial advice or a security audit.

Groq or OpenAI can provide explanations in Telegram. With `AI_PROVIDER=none`, rule-based lookup and risk scoring still work. AI cannot place orders. Market activity alone cannot establish why a token moved.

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
5. Click **Explore sample report**, then choose Ember, Wisp, or Pollen. The app displays a synthetic-data banner and uses a fixture-only endpoint; it does not call CoinGecko for the preview.

For a fresh environment, configure `DATABASE_URL`, Telegram credentials and CoinGecko credentials as described in the [development guide](docs/development.md). Use migrations 0000–0004 for a fresh installation. A new database must be migrated before enabling the webhook. The hosted webhook also needs `TELEGRAM_BOT_ENABLED=true`, `TELEGRAM_WEBHOOK_SECRET`, `TERPS_MINI_APP_URL`, and a verified TLS CA configuration where required. Set `AI_PROVIDER=none` for the temporary keyless research mode; an AI key is optional. Deepgram is optional; without a real speech provider, voice is unavailable and Telegram audio is not downloaded. Keep all values in local `.env` or hosted secret storage.

Run the application checks with `pnpm validate`. This includes linting, formatting, type-checking, unit tests, architecture/migration checks, production builds, and Playwright browser tests. The Playwright tests use the production build; run `pnpm build` before invoking `pnpm test:e2e` by itself.

## Built during the hackathon

During the December 2026 Long Tail build window we implemented Telegram authentication, CoinGecko token discovery, deterministic risk scoring, the research dashboard, consent-gated voice support, durable webhook processing, the SOL paper sandbox and interactive hourly charts.

## Scope and limitations

- SOL-PERP is the only simulation market. Leverage caps are 10×, 5×, 2× and no new entries for low, moderate, high and critical risk respectively. Liquidation is evaluated on portfolio requests, not continuously.
- The bot can decline voice messages when transcription is unavailable. Telegram text and authenticated charts have been exercised in production. A full production paper order round trip remains unverified.
- See the [recording guide](docs/demo-walkthrough.md) and [submission checklist](docs/submission-readiness.md).

See the [roadmap](docs/roadmap.md), [application architecture](docs/architecture.md), [risk engine](docs/risk-engine.md), [design system](docs/terps-design-system.md), and [custom protocol status and design](docs/custom-perps-architecture.md).
