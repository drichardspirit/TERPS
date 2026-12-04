# Decision 0003: Use Postgres before introducing a separate queue service

Status: accepted

Supabase Postgres is the persistence baseline. Background coordination will start with Postgres-backed jobs and an outbox. No Redis or external queue service is introduced before measured throughput or reliability needs justify one.
