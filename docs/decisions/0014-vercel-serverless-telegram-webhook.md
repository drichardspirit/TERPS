# Decision 0014: Vercel Functions and Supabase for the submission Telegram webhook

**Status:** Accepted for the submission adaptation; deployment remains unverified.<br>
**Date:** 2026-12-11<br>
**Supersedes:** The M5 single-worker deployment assumption in [Decision 0010](0010-telegram-nlp-and-voice.md), for the Vercel-hosted webhook only.

## Context

The current repository has a Node HTTP worker whose replay, consent, rate-limit, and conversation state is in process memory. Vercel Functions may run in separate instances and are not a safe deployment target for that worker unchanged. The available Vercel account/project is not linked to this checkout, so actual Vercel Daemon access cannot be confirmed. The submission cannot add paid hosting or an unverified service dependency.

## Decision

- Keep the Next.js app and Telegram Bot API webhook on Vercel. The new Node.js route is `POST /api/telegram/webhook`; `apps/web/vercel.json` registers a daily metadata-maintenance Function. Set the webhook's `max_connections` to one for predictable arrival order, but do not rely on that setting for correctness.
- Use the existing Supabase-compatible Postgres/Drizzle boundary as the durable source of truth for update IDs and job states, voice consent, rolling per-chat rate-limit events, and the short canonical-token context. Do not use process memory for any of those Vercel guarantees.
- Keep update IDs as unique inbox keys. Persist a validated payload only while it is unclaimed; transactionally lock and claim `received → processing`, return the canonical stored payload, and clear the payload in that same transaction. Completion or failure retains only the update ID, state, attempt count, timestamps, and coarse failure code. The current cleanup does not prune terminal inbox rows, so those identifiers and job metadata are retained indefinitely. A bounded retention proposal is documented below but is not implemented.
- A duplicate delivery can claim an existing `received` row after a Function failed between insert and claim. A row already `processing`, `completed`, or `failed` cannot run again. A stale unclaimed or processing row becomes terminal `failed` after five minutes and its payload is cleared. The route acknowledges terminal failure instead of automatically replaying a request that may already have called a paid provider. The user can resend the text or send a new voice note.
- Persist only private-chat updates with content. Other update IDs are recorded with an ID-only payload and completed without calling the assistant. Reject missing/wrong webhook secrets before reading the request body; enforce a 64 KiB limit and Telegram update schema validation.
- Store a hash of each random voice-consent callback ID and the minimum associated metadata: source update ID, Telegram chat/user IDs, file ID, MIME type, declared duration/size, creation and five-minute expiry. Never store voice bytes or transcripts. `consumeVoiceConsent` uses a database transaction that conditionally changes `pending → consuming`, checks user/chat/expiry, reads the file ID into invocation memory, and clears the stored file ID before commit. Only after the transaction commits may the assistant call Telegram `getFile`, download audio or invoke transcription. Parallel/double clicks yield one winner. A crash after consumption is fail-closed; the user must send a new voice message.
- Store recent request events to enforce the existing per-chat limits across Functions. Serialize the count/insert decision with a transaction-scoped Postgres advisory lock; expire events after the rolling minute. Persist only the canonical token address and its 30-minute expiry for follow-up context; do not persist text history or transcripts.
- Keep the existing in-memory Node worker for local development. The shared processor in `packages/telegram-assistant` accepts a state interface and is independent of Vercel and Postgres; the worker uses its memory fallback while the Vercel route injects the database repository.
- Do not use Vercel Daemons, Queues, Redis, or another host in this adaptation. The Function has `maxDuration=60` as a conservative cap. Each webhook invocation and the daily Vercel Cron route perform best-effort cleanup of expired consents, stale payloads, rate events, and expired token context. Neither currently deletes terminal inbox rows. Correctness does not depend on Cron: expiry and replay checks happen in webhook requests. A delayed/missed cleanup can leave expired metadata physically stored until a later successful cleanup, but it cannot make expired consent valid.
- Keep AI and speech providers behind the existing interfaces. The serverless runtime can serve text research without a speech provider, but it reports voice as unavailable; production never substitutes mock transcription. A real speech provider key is required for voice.

## Webhook lifecycle

```text
Telegram HTTPS POST
  → timing-safe secret check
  → bounded JSON and Telegram schema validation
  → Supabase insert (unique update_id, payload only while unclaimed)
  → transactionally claim canonical payload and clear stored payload
  → assistant state operations in Supabase
  → response/voice processing in Function memory
  → mark completed (or terminal failed) and return 2xx
```

If Postgres cannot accept or claim the update, return `503` so Telegram can retry. Once an update is claimed, automatic replay is prohibited because provider calls and Telegram sends are not transactionally coupled to Postgres. The Function may exceed its 60-second cap for a slow multi-provider voice request; the inbox then remains `processing` until a later webhook or daily cleanup marks it failed. A repeated update ID cannot start another transcription. This is an at-most-once side-effect policy, not an exactly-once delivery guarantee.

## Data lifecycle and privacy

- `telegram_webhook_inbox` is both the deduplication ledger and job-state table; there is no separate job table. A private update payload may remain stored after acceptance if processing has not claimed it yet. Claim clears it transactionally. An unclaimed or processing row older than five minutes is changed to terminal `failed` and its payload is cleared by the next webhook cleanup or maintenance run. Other-chat updates store only the update ID. Completed/failed rows retain the update ID, status, attempt/timing fields and bounded failure code. The current implementation never deletes these rows.
- Voice consent has three persisted statuses: `pending`, `consuming`, and `cancelled`. There is no persisted `expired` status; expiry is enforced by comparing `expires_at` with the current time. A pending row can hold the Telegram file ID only until it is cancelled, consumed, or physically deleted after expiry. Cancellation sets `cancelled` and clears the file ID immediately; the row remains until expiry cleanup. Consumption sets `consuming`, returns the file ID to invocation memory, and clears the stored file ID in the same transaction before commit and before any Telegram file lookup. The row remains until physical cleanup. If its timestamp expires while still pending, it is immediately unusable, but its row and file ID remain stored until cleanup deletes the expired row.
- The webhook handler invokes cleanup on incoming requests. The daily maintenance route is a second cleanup opportunity. `expireVoiceConsents` physically deletes expired consent rows; it does not run at the exact five-minute boundary. If no later webhook arrives and Cron runs as scheduled, physical deletion waits until that maintenance invocation; if cleanup is delayed or unavailable, the row can remain longer. Logical expiry is not physical deletion.
- `telegram_request_events` keep update ID, chat ID, request kind, and time for the rolling-minute limit and are deleted by cleanup once older than 60 seconds. `telegram_bot_sessions` keep one token address per chat until its 30-minute expiry and are physically deleted by cleanup. Deleting a webhook inbox row would also cascade to request-event and consent rows through their foreign keys.
- The downloaded bytes exist only in Function memory, are not sent to Postgres or disk, and are zeroed by the existing adapter/assistant after transcription. Transcript text is used in memory for research and a Telegram response, then discarded by the application.
- `/privacy` and the consent prompt disclose temporary Supabase storage of message/file metadata, five-minute logical consent expiry, provider processing, and the no-audio/no-transcript-storage policy. They now clarify that expired consent cannot authorize a download and physical deletion waits for a webhook-triggered or scheduled cleanup. Keep this distinction in future copy: expiry disables consent immediately but does not itself delete the row or file ID.

### Webhook inbox retention review — proposal only

The update ID must remain unique in the inbox for as long as Telegram may legitimately redeliver that update. Telegram documents that incoming updates are not kept longer than 24 hours and that unsuccessful webhook requests are retried for a “reasonable number of attempts,” without publishing a precise retry duration. It also documents that `update_id` values may become random after at least a week without updates. See the [Telegram Bot API update and webhook documentation](https://core.telegram.org/bots/api).

Recommend retaining only terminal, payload-free inbox rows for **8 days from receipt**, then deleting them in the existing maintenance route after `failStaleUpdates` runs. Eight days exceeds both the documented 24-hour update-storage period and a full seven-day update-ID sequence-reset interval; the extra day is an operational margin, not a Telegram retry guarantee. The deletion predicate must require `status IN ('completed','failed')`, `payload IS NULL`, and an age of at least eight days. It must never delete `received` or `processing` rows directly. The webhook path may run the same bounded cleanup opportunistically. No schema change appears necessary for this proposal, but its implementation and tests have not been authorized or added.

While the row exists, duplicate delivery conflicts with its primary key and cannot be processed again. After deletion, the same update ID could be inserted and processed again if a request carrying the valid webhook secret were replayed after the retention window. Telegram's documented update lifetime makes this outside the normal platform redelivery window; the secret header remains a critical trust boundary. If the product requires replay rejection beyond that window, keep a durable compact tombstone or design another bounded replay ledger before deleting IDs.

Eight-day retention bounds per-update operational history. It preserves status/failure metadata for a short support window, but cannot recover a claimed request because the payload is intentionally cleared. After pruning, per-update auditability is lost; aggregate operational metrics would need a separate design. Before implementation, test the retention boundary, duplicate delivery inside the window, replay after expiry, cascaded cleanup of dependent rows, and proof that active/nonterminal rows and payloads are not pruned.

## Security and failure behavior

- Authentication and request validation precede all database writes. Secret comparison uses a constant-time operation after a length check.
- All seven TERPS tables have RLS enabled with no client policies. Migration `0003` also revokes table privileges from `PUBLIC` and, when present, Supabase's `anon`, `authenticated`, and `service_role` roles. The Mini App and webhook do not use the Supabase Data API; only the server-side Postgres connection accesses these tables. Keep `DATABASE_URL` server-only and use the project database owner connection copied from Supabase. The explicit revokes protect against projects whose `public` schema defaults grant Data API access to newly created tables.
- A unique inbox primary key plus an atomic status transition prevents parallel Functions from processing one update twice. Claimed requests use the payload read from Postgres, never a replay request's replacement body.
- Consent is bound to both private chat ID and Telegram user ID. The SQL transition checks both identifiers, pending status and database-visible expiry; no call to `getFile` or transcription can occur before the transaction commits.
- Provider and Telegram API exceptions do not log tokens, update payloads, transcripts or provider response bodies. Failed job rows keep only a bounded reason code.
- Exactly-once effects are impossible across Postgres, Telegram, CoinGecko, AI and transcription APIs. To avoid duplicate provider spend, the implementation intentionally does not retry after a claimed handler may have started side effects. Failed user requests need a new message; consumed voice consent needs a new voice message and new consent.
- PostgreSQL advisory-lock rate limiting is per chat and request type. It is not a distributed transaction with provider billing. The Vercel route remains private-chat-only.

## Operations and configuration

Migrations `0000`–`0003` have been applied and schema-verified in the dedicated TERPS Supabase project, with real database operations exercised there. For a fresh project, inspect migration state and apply `packages/database/drizzle` migrations before enabling the route. Configure server-side `DATABASE_URL`, `TELEGRAM_BOT_ENABLED=true`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, public HTTPS `TERPS_MINI_APP_URL`, and CoinGecko settings. `AI_PROVIDER=none` enables temporary keyless research mode with local rule-based token parsing, CoinGecko facts and deterministic risk; it generates no AI interpretation. To enable AI later, select OpenAI or Groq and configure its server-side key. Configure `SPEECH_PROVIDER=deepgram` and `DEEPGRAM_API_KEY` for real voice. Configure a separate `CRON_SECRET` for the maintenance route. Register Telegram at `/api/telegram/webhook`; do not put keys in the browser, repository, URL path, command history or logs.

The Vercel Daemons documentation advertises a public beta, but no Daemon availability was verified against TERPS's actual account. This implementation does not depend on Daemons. The Function and Cron path should be enabled only on an account/deployment whose available plan and quotas have been checked; do not select a paid plan or service for this submission.

## Validation requirements

- Unit and integration tests for missing/mismatched webhook secrets, timing-safe length handling, oversized and malformed bodies, schema rejection, unique update insert, parallel claim, duplicate Telegram delivery, canonical payload replay, and database insert/claim failures.
- Consent tests for five-minute expiry, wrong user/chat, cancellation, parallel consume, consumed-ID replay, stored file-ID clearing, and assertions that `getFile`, download and transcription occur only after successful atomic consume.
- Tests for rate-limit concurrency/window expiry, previous-token expiry, failure before claim followed by retry, crash/timeout after claim, stale-job cleanup, and no retry after terminal failure.
- Migration checks and a production build of both Next.js and the local worker. When a Supabase database is available, run the migration and repository integration tests there, then verify both webhook text and voice end to end with a real private Telegram chat. Never represent mocked provider tests as live integration.

## Consequences and remaining limits

- The same Next.js project can serve Mini App and webhook traffic without a second host. The route is bounded by serverless duration and depends on Supabase availability; it is not a continuously running worker.
- Supabase persistence removes the Vercel instance-local consent/replay race. The standalone local worker is still single-process only.
- User payload is stored until claim or stale-job failure. A crash after claim intentionally drops automatic work and requires user resend. Telegram callback acknowledgements may have already happened, so the bot should instruct the user to send a new voice note if processing failed.
- Consent expiry is enforced synchronously, while physical deletion waits for webhook/maintenance cleanup. Terminal inbox IDs are currently retained indefinitely; the eight-day cleanup is a recommendation only and changes replay behavior after that window.
- Actual Vercel account/plan/Cron availability, hosted secrets, Telegram webhook registration, provider quotas, live transcription and end-to-end interaction remain unverified. The dedicated Supabase project has migration/schema verification and database-operation checks; this is not production deployment verification.
