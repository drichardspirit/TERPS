# Decision 0010: Telegram NLP and voice processing

**Status:** Accepted for Milestone 5
**Date:** 2026-12-10

## Context

Milestone 5 adds natural-language token research and Telegram voice transcription to the existing TERPS Mini App and worker. The domain already defines provider-neutral analysis and speech-to-text interfaces. The implementation must not let AI calculate or alter deterministic risk, access arbitrary tools, or execute trading actions. Voice processing also needs explicit consent, bounded resource use, and a defined retention policy.

## Decisions

### Provider adapters and data flow

- Keep `AnalysisProvider` and `SpeechToTextProvider` as the application-facing contracts. Do not add provider SDK dependencies to the domain package.
- Use OpenAI's Responses API with strict JSON Schema output for affordable natural-language intent extraction and short interpretation. Use `store: false` and no model tools. The model is configurable behind `AI_PROVIDER` and `OPENAI_MODEL`; a deterministic mock is local-development-only.
- Use Deepgram's pre-recorded transcription API with the configurable Nova-3 model. Telegram Ogg/Opus audio is passed as containerized audio; no local speech-recognition runtime or audio conversion service is added.
- Provide fixed deterministic AI and speech mocks only for local development. The speech mock does not fetch or inspect audio; it returns the visibly labeled fixture transcript `Analyze EMBER`. Production startup rejects both mock providers.
- Construct adapters only in `apps/worker`. Credentials remain server-side and are never logged or passed to the Mini App.
- Validate model intent and narrative output with Zod. A model-extracted token query must appear in the user's original message; a model cannot invent a mint or ticker for a lookup. If no query is present, only a pronoun-only follow-up may reuse the chat's short-lived prior token context.
- The agent fetches market data through `TokenMarketDataProvider`, validates its normalized contract, and calculates risk with `@terps/risk-engine`. It does not pass the risk report to the AI. The narrative schema contains no risk fields, output containing numbers or trade instructions is rejected, and the deterministic report is returned separately.
- Bot text is sent as plain text without Telegram HTML/Markdown parse mode. The Mini App button uses the canonical address returned by the market-data provider and the operator-configured `TERPS_MINI_APP_URL`.

### Consent, retention, and replay

- Require a separate inline-button consent for every voice message. Receiving a voice update only stores an opaque callback ID, Telegram file ID, chat/user IDs, duration, MIME type, and expiry in memory. It does not call Telegram `getFile` or a transcription provider.
- Consent expires after five minutes, is bound to the same private-chat user, and is deleted before external calls. Cancellation downloads no audio. Replayed callback updates are ignored by a bounded in-memory update-ID cache.
- Limit voice notes to two minutes and 20 MB. Download only after consent, retain audio only in process memory during transcription, zero application-owned byte buffers when the provider call completes, and write no audio or transcript to database or disk.
- Keep prior token context in memory for 30 minutes. It contains the canonical mint only, not transcript history. Restart clears both consent and context.
- Telegram retains the original voice message in the user's Telegram chat according to the user's Telegram settings. Deepgram and OpenAI provider handling is governed by their current terms and account-level data controls; TERPS does not claim those providers retain nothing. Review those controls before production use with real users.
- Restrict the bot to private chats, require Telegram's webhook secret header with a configured secret of at least 32 characters, cap the request body at 64 KiB, validate updates before dispatch, and apply per-chat in-memory request limits (10 text requests and 3 voice transcriptions per rolling minute).
- Voice consent state and de-duplication are process-local. Run a single worker replica for this milestone. Do not horizontally scale the bot until pending consent and replay state move to a durable, privacy-reviewed coordination design.

### Mini App and scope

- The research handoff opens the existing authenticated Mini App with `/?research=<canonical-mint>`. The UI auto-runs that query only after its current auth/session bootstrap succeeds.
- This milestone supports research and explanation only. It does not create a wallet flow, trading endpoint, trading adapter, perpetual-market lookup, transaction, or protocol integration.

## Consequences and limitations

- OpenAI Responses uses strict JSON Schema output (`text.format`) and the application validates again. Model refusal, incomplete output, invalid output, and provider errors use safe fallbacks; provider response bodies and credentials are not returned to users or logs.
- The current market contract does not include holder concentration, mint/freeze authorities, swap counts, liquidity history, or a causal event feed. The assistant must say that a single market snapshot cannot establish why a token moved.
- There is no conversation-history store, durable consent store, webhook queue, or multi-replica idempotency. Context is intentionally ephemeral.
- A live end-to-end voice demonstration requires a Telegram bot token, webhook secret, public HTTPS worker URL, HTTPS Mini App URL, OpenAI key, Deepgram key, and CoinGecko key (or clearly labeled fixture mode). Automated tests stub provider calls and do not transmit test audio to external services.
- A real-user launch still requires provider retention/contract review, jurisdiction-specific recording/consent review, operational abuse monitoring, and webhook/worker availability review.

## References

- [Telegram Bot API](https://core.telegram.org/bots/api)
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)
- [Deepgram pre-recorded audio](https://developers.deepgram.com/docs/pre-recorded-audio)
- [Deepgram encoding and Ogg/Opus support](https://developers.deepgram.com/docs/encoding)
