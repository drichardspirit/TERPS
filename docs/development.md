# Development

Requirements: Node.js 22.12 or newer, pnpm 10.32 or newer, and Docker Desktop for local Postgres.

1. Run `pnpm install` from the repository root.
2. Copy `.env.example` to `.env` when local settings are needed.
3. Set a local-only `POSTGRES_PASSWORD` in `.env`, then start Postgres with `docker compose up -d postgres` when database work is introduced. The repository contains no default database password.
4. Run the Mini App with `pnpm dev`; run the worker with `pnpm dev:worker`.
5. Run `pnpm validate` before submitting changes. This includes lint, format, type-check, unit tests, architecture and migration checks, production builds, and the Playwright HTTP smoke test.

Migration validation runs Drizzle Kit's history check and rejects empty SQL files. Milestone 0 intentionally has no schema or migration; add reviewed migrations with the database work.

The web liveness endpoint is `/api/health`. The worker liveness endpoint is `/health` on port 3001 by default. Health endpoints do not require external credentials in Milestone 0.
