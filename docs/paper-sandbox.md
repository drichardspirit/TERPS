# M7 · SOL paper sandbox

This application milestone is independent of the earlier M7 devnet SDK plan. The Anchor scaffold remains inert. Postgres is authoritative only for simulated balances. No wallet, blockchain, real collateral or AI decision is involved.

Open Perps from a verified Telegram Mini App session. Guests and local demo identities cannot operate portfolios. The server resolves the cookie to users.id. It requires a same-origin JSON POST and obtains fresh reference and risk data for every operation. The browser submits a preview price only as an equality constraint. Refresh and preview again on price change. A client UUID identifies each opening. Closing uses the position UUID and the current mark. An account row lock serializes updates across connections. The immutable opening ID and one settlement event per position prevent repeated debits and credits. On a lost response refresh history before placing another order.

## Simulation assumptions

SOL-PERP uses CoinGecko SOL/USD simple price with last_updated_at and a simulated 1 USD per virtual USDC. Wrapped SOL on Solana supplies separate pool evidence for the existing risk engine. The opening event records the risk report and timestamps. Pool freshness measures retrieval only. Missing signals lower coverage. Invalid assessment, zero coverage, missing price or liquidity and critical risk block entry. Low, moderate, high and critical caps are 10, 5, 2 and 0 respectively. A mark older than 120 seconds, in the future or before the last accepted timestamp pauses settlement. Critical or missing risk allows exits with a fresh mark.

Each portfolio begins with 10,000 virtual USDC. Minimum margin is 1 and at most 20 positions can be open. Each is isolated and closed in full. The latest 50 events are displayed. All amounts are integer millionths. Reference prices are rounded to six decimals at ingestion. For margin M, leverage L, entry E and mark P:

- Entry exposure N = M × L. Quantity is N/E SOL, displayed truncated to nine decimals.
- Gross PnL is N × (P − E) / E for longs and its negative for shorts, truncated toward zero.
- Entry fee is 5 basis points of N, debited separately. Exit fee is 5 basis points of N × P/E. Funding is a simulated charge on both sides of 1 basis point of N per eight hours, prorated by elapsed milliseconds. Charges round up to one micro-unit.
- Maintenance is 0.5% of N rounded up. Liquidation occurs on a sampled mark when M + gross − funding − exit fee is at or below maintenance. The estimate solves that equality before rounding. Gaps can cross the threshold. Return at least zero to cash. Net result is the returned amount less M and entry fee. There is no debt or additional penalty.
- No order book, slippage, continuous keeper or exchange funding feed. The visible sandbox checks every minute outside preview and on requests. It can miss excursions between checks. The account stores its original funding. Each position stores model 1, margin, leverage, side, entry, opening timestamp, entry fee, both fee and maintenance rates, funding rate and interval. These terms also travel with the opening and settlement events. Changing defaults affects future orders only. Preserve the v1 formulas when adding versions. Unknown versions fail closed. Realized performance reconciles cash and open costs against the original seed.

## Local review

Use the existing pnpm workspace. Configure a fresh local PostgreSQL database and server-only Telegram and CoinGecko credentials as described in the development guide. Use one CA source only. Review 0004_paper_sandbox.sql before running Drizzle. Drizzle schema.ts and snapshot 0004 describe all ten tables. Preserve the additional SQL revocations on the three tables and identity sequence when generating changes. Use migrations only, never schema push.

The verified Telegram session supplies the internal TERPS UUID. Parameterized queries scope accounts, positions and history to that UUID. The composite foreign key prevents cross-owner event links. RLS has no client policies. Owners normally bypass RLS, so the backend is responsible for ownership checks. The expected runtime is the trusted table owner. Verify its effective access separately from the migration login. Do not grant Data API roles access or map Telegram IDs to Supabase auth.uid().

For a later authorized preflight, use verified TLS with only DATABASE_CA_CERT_PATH locally and only DATABASE_CA_CERT_BASE64 on Vercel. Use a direct or session pooler connection for migration. Check the target project, migration history and hashes through 0003, public.users UUID key, absence of paper objects, schema privileges, role membership and recovery options. Check transaction pooler runtime identity separately. Stop on differences.

PowerShell from the repository root, using separate empty loopback databases and local authentication configured for the postgres user:

```powershell
$env:DATABASE_URL='postgresql://postgres@127.0.0.1:5432/terps_local'
pnpm.cmd run check:migrations
pnpm.cmd exec drizzle-kit migrate --config packages/database/drizzle.config.ts
pnpm.cmd --filter @terps/web dev
```

Use a Telegram HTTPS test origin for a verified session. For automated tests in another terminal, create a new empty terps_paper_test database for each run. The integration suite executes all SQL files there and does not reset it.

```powershell
$env:PAPER_TEST_URL='postgresql://postgres@127.0.0.1:5432/terps_paper_test'
pnpm.cmd exec vitest run apps/web/src/lib/paper.test.ts
pnpm.cmd run lint
pnpm.cmd run build
pnpm.cmd run test:e2e
```

Before release verify the deployed origin check, database role and grants, provider quotas and throttling, and the full flow on a Seeker with Telegram. Review migration timing and backup plans separately.
