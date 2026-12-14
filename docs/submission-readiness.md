# TERPS submission readiness — Long Tail hackathon

Checked against the [official Long Tail hackathon page](https://superteam.fun/earn/hackathon/long-tail) and the [Trading & Financial Markets track listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/). Requirements can change; recheck the portal before submitting.

## Confirmed requirements

- **Track fit:** The Trading & Financial Markets track explicitly includes risk dashboards and tools for finding, sizing, executing, and managing Solana positions. It judges usefulness, meaningful CoinGecko data use, end-to-end execution, Solana integration, and design/demo quality. Showing profit is not required.
- **Build window and existing work:** The hackathon build window is 1–15 December 2026. An existing project may enter only with a new, clearly separate feature built from 1 December, described in the README. The research product's M0–M5 work was completed from 4–10 December 2026. Subsequent work added persistent Telegram processing, interactive charts and simulated SOL positions.
- **Links:** A live app or demo link and a public GitHub repository are required. A deployed production application is not explicitly required by the listing, but a working, judge-accessible app/demo link is. Confirm what URL the submission form accepts.
- **Video:** A public demo video of at most 3 minutes is required. The listing accepts YouTube, Loom, or X links.
- **README:** Must contain setup steps, `.env.example` with no real keys, a short “How CoinGecko API is used” section, a “How Solana is used” section, 2–4 screenshots or GIFs, and a description of what TERPS built from 1 December onward.
- **Data integrity:** Attribute CoinGecko data wherever it appears. Leaked API keys and fabricated results disqualify an entry. The official attribution guide allows “Powered by CoinGecko API” near the data.
- **Solana/trading scope:** The track accepts Solana on-chain data as Solana integration. Its FAQ says devnet or mainnet is acceptable and paper trading is fine.

Sources: [hackathon page](https://superteam.fun/earn/hackathon/long-tail), [Trading & Financial Markets listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/), and [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide).

## Submission copy

TERPS helps Solana traders investigate a token in Telegram, see how much evidence supports its risk score, and practice position sizing with virtual USDC. CoinGecko provides market data. Fixed rules determine risk and leverage limits. The optional AI assistant explains observations without controlling scores or orders.

- [Live web preview](https://terps-six.vercel.app/) and [Telegram bot](https://t.me/theterpsbot)
- [Public source](https://github.com/drichardspirit/TERPS)
- [Recording guide](demo-walkthrough.md) · add your public video URL in the submission form.
- [Paper sandbox assumptions](paper-sandbox.md) · only SOL-PERP, virtual funds, no deployed Anchor market.

## Final checks

Verify all links signed out, check the deadline in the portal and submit once. Show real CoinGecko attribution and timestamps. Label sample data. Show paper settlement only after a successful test. Skip voice unless consent and transcription work end to end.

For deployment and privacy details see [development](development.md) and [Decision 0014](decisions/0014-vercel-serverless-telegram-webhook.md). The bounded inbox retention proposal is still pending.
