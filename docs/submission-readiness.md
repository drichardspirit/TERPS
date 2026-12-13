# TERPS submission readiness — Long Tail hackathon

Checked against the [official Long Tail hackathon page](https://superteam.fun/earn/hackathon/long-tail) and the [Trading & Financial Markets track listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/). Requirements can change; recheck the portal before submitting.

## Confirmed requirements

- **Track fit:** The Trading & Financial Markets track explicitly includes risk dashboards and tools for finding, sizing, executing, and managing Solana positions. It judges usefulness, meaningful CoinGecko data use, end-to-end execution, Solana integration, and design/demo quality. Showing profit is not required.
- **Build window and existing work:** The hackathon build window is 1–15 December 2026. An existing project may enter only with a new, clearly separate feature built from 1 December, described in the README. The research product's M0–M5 work was completed from 4–10 December 2026; later Telegram persistence, Vercel support, and M6 planning/scaffold work are local follow-up changes.
- **Links:** A live app or demo link and a public GitHub repository are required. A deployed production application is not explicitly required by the listing, but a working, judge-accessible app/demo link is. Confirm what URL the submission form accepts.
- **Video:** A public demo video of at most 3 minutes is required. The listing accepts YouTube, Loom, or X links.
- **README:** Must contain setup steps, `.env.example` with no real keys, a short “How CoinGecko API is used” section, a “How Solana is used” section, 2–4 screenshots or GIFs, and a description of what TERPS built from 1 December onward.
- **Data integrity:** Attribute CoinGecko data wherever it appears. Leaked API keys and fabricated results disqualify an entry. The official attribution guide allows “Powered by CoinGecko API” near the data.
- **Solana/trading scope:** The track accepts Solana on-chain data as Solana integration. Its FAQ says devnet or mainnet is acceptable and paper trading is fine.

Sources: [hackathon page](https://superteam.fun/earn/hackathon/long-tail), [Trading & Financial Markets listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/), and [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide).

## Paste-ready project description

**TERPS is a Telegram-native research terminal for Solana tokens, built around CoinGecko Onchain data.** It resolves token markets through a provider adapter, keeps sourced market evidence separate from interpretation, and calculates a deterministic risk score with visible factor explanations and missing-data penalties. The local dashboard runs with clearly labeled synthetic cases. The Telegram bot supports temporary keyless research mode using local rule-based token parsing, CoinGecko market facts, and deterministic risk; it does not generate AI interpretation. Provider-backed AI and consent-gated real voice are optional and require separate service configuration. The hosted Telegram path still requires end-to-end verification; voice requires explicit consent before audio download and transcription. TERPS is research-only today: the custom Anchor perpetuals program is an incomplete development scaffold with no executable market or trading.

**Problem:** Long-tail Solana tokens are hard to evaluate from fragmented market information, and users may mistake incomplete evidence or generated commentary for a reliable risk assessment.

**Solution and differentiators:** TERPS attributes provider-backed market data, exposes provenance and missing evidence, and computes the score through a versioned deterministic engine independent of AI. The current keyless mode explains no facts with AI; it returns sourced observations and deterministic risk only. Provider-backed AI can be enabled later but cannot set the score or act on trades. Telegram text and, when a real speech provider is configured, consented voice complement the responsive research terminal; local demo fixtures remain clearly marked as illustrative.

**Technology:** Next.js, strict TypeScript, Telegram Bot API/Mini App, CoinGecko Onchain API, PostgreSQL session persistence (Supabase-compatible), optional provider-neutral AI and speech adapters, and a separate Rust/Anchor development scaffold. CoinGecko supplies Solana on-chain market data; no wallet, trade execution, or perp market is implemented.

**Built during the hackathon:** M4 added the Terps research experience and labeled demo cases; M5 added Telegram text NLP and consent-gated real voice-processing integration. M0–M3 provide the application foundation, authentication, market-data adapters, and deterministic risk engine. Live Telegram/provider end-to-end use still requires configuration and verification.

## TERPS status

### Meaningful CoinGecko API use — implemented; provider adapter live-check passed

The web research API uses the CoinGecko Onchain adapter for authenticated Telegram sessions. A direct Wrapped SOL lookup returned provider-sourced data on 11 December 2026. The local demo UI deliberately uses fixtures; live app route requires Telegram authentication and database configuration.

### Solana integration — implemented through on-chain market data

Research resolves Solana mint addresses and requests the `solana` network through CoinGecko. No wallet, transaction, or working TERPS perp program exists.

### Working demo — local fixture flow verified

Ember works offline and is clearly labeled synthetic. The live authenticated app path is not configured in this checkout.

### Telegram NLP and voice — Vercel adaptation implemented; live run not verified

`POST /api/telegram/webhook` verifies Telegram's secret header, validates bounded JSON, and uses Supabase Postgres as the durable source for update-ID replay protection, job state, one-time voice consent, rolling request limits and short token context. A transaction claims each update from the canonical inbox payload and clears message content at claim time. Consent is bound to chat and user, expires after five minutes, and is atomically consumed while clearing the Telegram file ID before `getFile`, audio download or transcription. Audio and transcripts are never stored by TERPS. Failed/uncertain provider work is not automatically replayed; the user may need to resend. A daily Vercel maintenance route purges expired consent/rate/context metadata and fails stale jobs. The Function is capped at 60 seconds.

The shared processor remains provider-neutral. Vercel Daemons are not used because project-specific availability could not be verified; the implementation uses a normal Vercel Function and daily Cron only. The local Node worker remains a separate single-process option using in-memory state. See [Decision 0014](decisions/0014-vercel-serverless-telegram-webhook.md).

Unit tests cover webhook authentication and validation, duplicate IDs, recovery before claim, terminal failure without replay, persistent-consent behavior, expiry, and the ordering of consent consumption before Telegram file access. Migrations 0000–0003 were applied and schema-verified in the dedicated TERPS Supabase project, and real database operations were exercised there. Those were configured integration checks, not production deployment verification; the checked-in `pnpm validate` suite checks migration consistency but does not connect to Supabase or reproduce those database integration checks on a clean clone.

On 12 December 2026, `pnpm.cmd run validate` passed: lint, formatting, type-checking, 194 unit tests across 19 files, architecture checks, four-migration checks, web/worker production builds, and 7 Playwright tests. A separate relative-link check passed for the reviewed Markdown files. This validation does not deploy the app or connect to Supabase. The proposed bounded inbox retention is not implemented; see [Decision 0014](decisions/0014-vercel-serverless-telegram-webhook.md).

No successful Vercel webhook deployment or end-to-end Telegram text interaction has been verified. A direct CoinGecko Wrapped SOL lookup verified the provider adapter only; it does not verify the authenticated app route. A deployer must configure production database/TLS, Telegram, CoinGecko, Mini App URL and any required Cron settings in secret storage. AI is optional in temporary `AI_PROVIDER=none` mode; this mode does not generate AI explanations. Speech is optional: without a real speech provider, the hosted bot reports voice as unavailable and does not download Telegram audio. See the [Vercel deployment setup](development.md#vercel-telegram-deployment).

The user-facing consent and `/privacy` text now says that five-minute expiry immediately disables consent, while physical deletion of expired consent/file metadata occurs during a later webhook or maintenance cleanup. The database inbox still retains payload-free update/job identifiers indefinitely; the proposed bounded retention policy remains unimplemented and requires separate approval and tests.

### Custom protocol — design approved; implementation not operational

M6.0 custom-perps design-freeze documentation is approved. M6.1 created the pinned Rust/Anchor scaffold and `Cargo.lock`; Rust formatting and the host unit test passed. Strict Clippy fails on five upstream Anchor macro `unexpected_cfgs` warnings. The pinned Anchor CLI build hit a `rustc` SIGBUS while compiling `solana-zk-sdk`; SBF build and local validator program loading remain unverified. There is no financial logic, protocol SDK, deployed program, executable market, real collateral or live trading. Do not present the custom protocol as operational.

### README and environment example — updated and reviewed

The README has setup, CoinGecko, Solana, limitations, and hackathon-work sections. `.env.example` contains placeholders, not live credentials. Local post-M5 commits remain unpublished.

### 2–4 screenshots/GIFs — two captured

The README includes mobile and desktop captures of the Ember fixture in `docs/screenshots/`. Both keep the synthetic-data label and illustrative score disclaimer visible.

### Public GitHub repository — baseline public; follow-up commits local only

The public repository is `https://github.com/drichardspirit/TERPS`. `origin/master` remains at the M0–M5 baseline. Post-M5 updates, including this readiness/documentation set, are committed locally only and have not been pushed. Push requires separate approval.

### Live app/demo URL — unknown

No deployment URL is documented or configured. Deployment is not explicitly mandatory, but the form requires a judge-accessible app/demo link.

### Public demo video up to 3 minutes — pending recording

Follow [the demo walkthrough](demo-walkthrough.md); verify the final video is public and no longer than 3 minutes.

### Submission portal entry — pending

Submit through the official [Trading & Financial Markets listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/). Confirm the form’s exact deadline and fields before final submission.

## Do not claim

- Do not describe Ember, Wisp, or Pollen fixture values as live or on-chain data.
- Do not say TERPS has a working wallet, trade flow, SOL-PERP, liquidation, or deployed Anchor program.
- Do not say live Telegram voice was demonstrated until a consent-gated message completes through the configured Telegram and Deepgram services.
- Do not claim a public repository or deployed URL until the link is confirmed.
