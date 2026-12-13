# TERPS submission demo walkthrough

Target duration: **2 minutes 50 seconds maximum**. The Long Tail submission asks for a public video no longer than 3 minutes. Keep the recording public to anyone with the link and leave a short buffer under the limit.

## Recording gate

The preferred recording uses the live CoinGecko path in the authenticated Telegram Mini App, then shows Telegram text and consented voice. The public Vercel homepage and health endpoint returned HTTP 200 in a low-volume smoke check. Migrations and real database operations were verified against the dedicated TERPS Supabase project, but the production database connection, hosted Telegram webhook, live Telegram interaction, and real transcription have not been verified. A direct live CoinGecko Pro lookup for Wrapped SOL succeeded on 11 December 2026; it verifies only the provider adapter.

If live app and Telegram services are not configured and tested before recording, use the public synthetic preview or offline Ember fixture and label it clearly as illustrative. Click **Explore synthetic demo** and choose a sample case. Do not present it as CoinGecko data, a real token assessment, a live Solana market, or a real voice transcript. A fixture-only recording does not demonstrate the live CoinGecko integration required by the Trading & Financial Markets track; disclose that limitation rather than recreating a bot response.

## Preferred live walkthrough

### 0:00–0:15 — Open TERPS in Telegram

Open the Mini App. Say: “Long-tail Solana tokens are difficult to evaluate quickly. TERPS puts sourced market evidence and deterministic risk in the research flow.”

### 0:15–0:55 — Research a token

Paste a verified Solana mint address into the terminal and research it. Show provider-backed data and the visible “Powered by CoinGecko API” attribution. Point out the retrieval time, market snapshot, and returned pools. If a value is missing, leave it visibly unavailable.

### 0:55–1:25 — Explain the risk report

Open the risk assessment and evidence details. Show the 0–100 deterministic score, band, factor contributions, data coverage, and missing signals. Say: “The model explains evidence; it never calculates or edits this score.”

### 1:25–1:55 — Ask a Telegram text question

In the configured private Telegram chat, send a verified mint address or token symbol, for example: **“Analyze BONK and show its risk factors.”** In temporary keyless mode, show the CoinGecko source, deterministic risk factors, and the explicit notice that no AI interpretation was generated. If a real AI provider is configured, show its interpretation separately from verified facts and confirm the risk score matches the deterministic report.

### 1:55–2:25 — Ask by voice, with consent

Send a voice note: **“Analyze this token and explain what the risk score means.”** Approve the inline consent button. Show consent first, then the transcript and research response. Do not imply audio is sent before consent. If live transcription is unavailable, skip this step and state voice is implemented but not configured for this recording.

### 2:25–2:50 — State the protocol status

Return to the product and close on the roadmap/status. Say: “TERPS is research-first. M6.0 is the approved design; M6.1 is an incomplete Anchor development scaffold. It has no financial logic, deployed market, wallet signing, or live trading.”

### Live token choice

Use a mint address verified through the live CoinGecko-backed app session immediately before recording. The direct provider smoke check used Wrapped SOL (`So11111111111111111111111111111111111111112`); it confirms the provider adapter but is not a long-tail token example and does not verify the UI route. Do not pre-record a price or risk score as if it were current; both can change with the market snapshot.

## Honest offline fallback

1. Open the public site or start the local web app. No account is required for the fixture preview.
2. Click **Explore synthetic demo**, then **Load illustrative Ember research case**.
3. Show the synthetic-data banner, invented mint/pool identifier, sample market snapshot, deterministic score, and evidence/missing-data details. The preview endpoint serves only the fixed Ember, Wisp, and Pollen cases and makes no live provider call.
4. Explain that local fixtures make the UI reliable offline but are not live market data and are not on-chain.
5. Describe Telegram text/voice and the custom protocol as implementation status only. Do not use a fake Telegram conversation or synthesized transcript as evidence of a live integration.

## Differentiation

- CoinGecko Onchain Solana market data is normalized with source and retrieval provenance.
- Risk is deterministic, versioned, and explainable; missing evidence is visible.
- In the temporary keyless mode, no AI layer is called; any later provider-backed explanation is limited to read-only evidence and cannot score or execute trades.
- Telegram is the intended native interaction surface; voice processing requires per-message consent.
- TERPS intends to own a custom Anchor perpetuals protocol. That is a longer-term direction, not an implemented trading capability.

## Final recording checklist

- Keep the video at or below 3 minutes and verify playback at the public link.
- Record the actual product, not slides alone; keep API attribution visible beside live data.
- Keep illustrative demo labels visible if using Ember, Wisp, or Pollen.
- Hide secrets, environment files, browser password managers, and unrelated desktop notifications.
- Use a clean 390-pixel mobile viewport or the Telegram Mini App, and keep text large enough to read in the final video.
- Do not show unconfigured NLP/voice or non-existent wallet/trading flows as working.
- End with the custom protocol status stated accurately: M6.0 design approved, M6.1 validation incomplete, and no market deployed or executable.
