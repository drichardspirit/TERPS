# Development

The product is branded TERPS. The current source tree and local database still contain legacy technical identifiers such as `@longtail/*` and the `longtail` database/user name; keep using those values until the M4 rebrand includes a reviewed, compatible migration. This documentation-only product decision does not rename packages, environment variables, or stored data.

Requirements: Node.js 22.12 or newer, pnpm 10.32 or newer, and Docker Desktop for local Postgres.

1. Run `pnpm install` from the repository root.
2. Copy `.env.example` to `.env` when local settings are needed.
3. Set a local-only `POSTGRES_PASSWORD` and `DATABASE_URL=postgresql://longtail:<password>@127.0.0.1:54329/longtail` in `.env`, then start Postgres with `docker compose up -d postgres` for Telegram authentication. Replace `<password>` with the same local-only password. The repository contains no default database password.
4. To use the browser demo without Telegram, set `LOCAL_AUTH_ENABLED=true` in local `.env` while `NODE_ENV=development`. This signs in a fixed demo user using an ephemeral process key. It is unavailable in production and its cookie expires when the dev server restarts. Keep the flag `false` in deployed environments.
5. For live token research, set `COINGECKO_API_KEY` and select `COINGECKO_API_PLAN=demo` for a Demo API key or `pro` for a Pro API key. The key is read only by the server. Local demo sessions use the clearly labeled fixture provider and work without a CoinGecko key.
6. Run the Mini App with `pnpm dev`; run the worker with `pnpm dev:worker`.
7. Run `pnpm validate` before submitting changes. This includes lint, format, type-check, unit tests, architecture and migration checks, production builds, and Playwright auth/UI checks.

Migration validation runs Drizzle Kit's history check and rejects empty SQL files. Migrations and Drizzle's journal are source-controlled because they define the reviewed PostgreSQL schema history.

The web liveness endpoint is `/api/health`. The worker liveness endpoint is `/health` on port 3001 by default. Health endpoints do not require external credentials in Milestone 0.

Token research is available to authenticated users through `POST /api/v1/tokens/research`. It accepts a Solana mint address, name, ticker, or supported Solscan/GeckoTerminal token link. Local demo mode uses a fixed synthetic TAIL fixture; all fixture values are labeled as illustrative and are not live provider data.
