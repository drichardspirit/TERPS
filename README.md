# LongTail

Telegram-native Solana token research and paper trading.

## Milestone 1 foundation

The web app verifies Telegram Mini App `initData` on the server, creates opaque HttpOnly sessions, and rejects replayed authentication data using a PostgreSQL unique constraint. The browser UI never uses `initDataUnsafe` for identity. Run PostgreSQL and configure `DATABASE_URL` and `TELEGRAM_BOT_TOKEN` before testing Telegram sign-in.

For local UI work outside Telegram, set `LOCAL_AUTH_ENABLED=true` only in a development environment. This enters a clearly labeled demo session; it does not connect a wallet or represent a Telegram user. See [development setup](docs/development.md) and [auth decision](docs/decisions/0005-telegram-auth-and-sessions.md).

## Foundation

The repository includes a Next.js Telegram Mini App shell, Telegram identity verification, durable auth sessions, a separate worker health service, package boundaries, local Postgres configuration, CI, and validation scripts. Token research, market-data providers, AI, and trading workflows are introduced in later milestones.

See [development setup](docs/development.md) and [architecture](docs/architecture.md) for details.
