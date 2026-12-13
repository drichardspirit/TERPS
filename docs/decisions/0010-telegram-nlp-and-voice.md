# Decision 0010: Telegram NLP and voice processing

**Status:** Accepted for Milestone 5
**Date:** 2026-12-10

## Context

Milestone 5 adds natural-language token research and Telegram voice transcription to the existing TERPS Mini App and worker. The domain already defines provider-neutral analysis and speech-to-text interfaces. The implementation must not let AI calculate or alter deterministic risk, access arbitrary tools, or execute trading actions. Voice processing also needs explicit consent, bounded resource use, and a defined retention policy.

## Decisions

### Provider adapters and data flow

- Keep `AnalysisProvider` and `SpeechToTextProvider` as the application-facing contracts. Do not add provider SDK dependencies to the domain package.
- Keep analysis provider-neutral. OpenAI's Responses API remains supported with strict JSON Schema output, `store: false`, and no model tools. For the hackathon's zero-budget demo, add an optional Groq Chat Completions adapter using strict JSON Schema and the supported `openai/gpt-oss-20b` model; it adds no SDK dependency and remains configured behind `AI_PROVIDER`/`GROQ_MODEL`. A deterministic mock is local-development-only. Groq free-tier limits and data controls must be checked before use; its current documentation says transient reliability/abuse logs may be retained for up to 30 days, with zero-data retention available in account controls.
- Use Deepgram's pre-recorded transcription API with the configurable Nova-3 model. Telegram Ogg/Opus audio is passed as containerized audio; no local speech-recognition runtime or audio conversion service is added.
- Provide fixed deterministic AI and speech mocks only for local development. The speech mock does not fetch or inspect audio; it returns the visibly labeled fixture transcript `Analyze EMBER`. Production startup rejects both mock providers.
- Construct server adapters in `apps/worker` and the authenticated `apps/web` webhook route. Credentials remain server-side and are never logged or passed to the Mini App.
- Temporary keyless deployment mode: `AI_PROVIDER=none` omits the analysis provider. Token-query extraction uses deterministic local rules, the market adapter retrieves provider-sourced facts, and the deterministic risk engine calculates the report. No AI interpretation is generated and no AI service receives the user's text. This is a limited fallback for deployments without an AI key, not a claim that an AI layer is active. Re-enable OpenAI or Groq later only after configuring the corresponding server-side credential.
- Validate model intent and narrative output with Zod. A model-extracted token query must appear in the user's original message; a model cannot invent a mint or ticker for a lookup. If no query is present, only a pronoun-only follow-up may reuse the chat's short-lived prior token context.
- The agent fetches market data through `TokenMarketDataProvider`, validates its normalized contract, and calculates risk with `@terps/risk-engine`. It does not pass the risk report to the AI. The narrative schema contains no risk fields, output containing numbers or trade instructions is rejected, and the deterministic report is returned separately.
- Bot text is sent as plain text without Telegram HTML/Markdown parse mode. The Mini App button uses the canonical address returned by the market-data provider and the operator-configured `TERPS_MINI_APP_URL`.

### Consent, retention, and replay

- Require a separate inline-button consent for every voice message. Receiving a voice update only stores an opaque callback ID, Telegram file ID, chat/user IDs, duration, MIME type, and expiry in memory. It does not call Telegram `getFile` or a transcription provider.
- Consent expires after five minutes and is bound to the same private-chat user. In the original local worker, the consent is removed before external calls and callback replay uses a bounded in-memory update-ID cache. The Vercel runtime uses a durable pending-to-consuming transaction and clears the file ID before any external call; see [Decision 0014](0014-vercel-serverless-telegram-webhook.md).
- Limit voice notes to two minutes and 20 MB. Download only after consent, retain audio only in process memory during transcription, zero application-owned byte buffers when the provider call completes, and write no audio or transcript to database or disk.
- Keep prior token context in memory for 30 minutes. It contains the canonical mint only, not transcript history. Restart clears both consent and context.
- Telegram retains the original voice message in the user's Telegram chat according to the user's Telegram settings. Deepgram, OpenAI, and Groq provider handling is governed by their current terms and account-level data controls; TERPS does not claim those providers retain nothing. Review those controls before production use with real users.
- Restrict the bot to private chats, require Telegram's webhook secret header with a configured secret of at least 32 characters, cap the request body at 64 KiB, validate updates before dispatch, and apply per-chat request limits (10 text requests and 3 voice transcriptions per rolling minute). The local worker stores these limits in memory; the Vercel route stores rolling request events in Supabase.
- The standalone local worker still has process-local voice consent and deduplication and must run as one replica. The Vercel submission route is a separate deployment adaptation with durable inbox, consent, replay, and rate-limit state; it does not depend on Vercel Daemons. See [Decision 0014](0014-vercel-serverless-telegram-webhook.md).

### Mini App and scope

- The research handoff opens the existing authenticated Mini App with `/?research=<canonical-mint>`. The UI auto-runs that query only after its current auth/session bootstrap succeeds.
- This milestone supports research and explanation only. It does not create a wallet flow, trading endpoint, trading adapter, perpetual-market lookup, transaction, or protocol integration.

## Consequences and limitations

- OpenAI Responses uses strict JSON Schema output (`text.format`) and the application validates again. Model refusal, incomplete output, invalid output, and provider errors use safe fallbacks; provider response bodies and credentials are not returned to users or logs.
- The current market contract does not include holder concentration, mint/freeze authorities, swap counts, liquidity history, or a causal event feed. The assistant must say that a single market snapshot cannot establish why a token moved.
- There is no conversation-history store. The local worker keeps a canonical token in memory; the Vercel route persists only that address with a 30-minute expiry. Neither runtime stores transcripts or voice audio.
- The Vercel implementation's unit tests stub provider and database operations; they do not replace PostgreSQL concurrency tests or a live webhook. A live text test needs Supabase migrations, Telegram bot token/webhook secret, public HTTPS Vercel URL, Mini App URL, a real analysis provider and CoinGecko configuration. Real voice additionally requires a configured transcription provider. No live service call or test audio is represented as verified by these unit tests.
- A real-user launch still requires provider retention/contract review, jurisdiction-specific recording/consent review, operational abuse monitoring, and webhook/worker availability review.

The later Vercel adaptation is a submission deployment path, not a change to the original local worker's memory behavior. See [Decision 0014](0014-vercel-serverless-telegram-webhook.md) for its persistence, retry, privacy and timeout guarantees.

## References

- [Telegram Bot API](https://core.telegram.org/bots/api)
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)
- [Groq Structured Outputs](https://console.groq.com/docs/structured-outputs)
- [Groq rate limits](https://console.groq.com/docs/rate-limits)
- [Groq data controls](https://console.groq.com/docs/your-data)
- [Deepgram first API request and free account credit](https://developers.deepgram.com/guides/fundamentals/make-your-first-api-request)
- [Deepgram pre-recorded audio](https://developers.deepgram.com/docs/pre-recorded-audio)
- [Deepgram encoding and Ogg/Opus support](https://developers.deepgram.com/docs/encoding)
