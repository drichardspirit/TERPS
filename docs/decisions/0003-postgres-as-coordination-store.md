# Decision 0003: Use Postgres before introducing a separate queue service

Status: accepted

Supabase Postgres is the persistence baseline for the TERPS application. Background coordination will start with Postgres-backed jobs and an outbox. No Redis or external queue service is introduced before measured throughput or reliability needs justify one. Postgres is not canonical state for custom perpetuals balances, positions, funding, oracle validity, or liquidation eligibility; those belong to the Anchor program on Solana as specified in [Decision 0008](0008-custom-terps-perps-protocol.md).
