# Decision 0006: CoinGecko on-chain market data

Status: accepted for Milestone 2.

## Context

LongTail needs to research long-tail Solana tokens by address, name, or ticker. The standard CoinGecko market endpoints use CoinGecko IDs and do not reliably cover new DEX tokens. CoinGecko documents its Onchain API token-address and pool-search endpoints for tokens that may not be listed in its main market catalogue.

## Decision

- Use CoinGecko's Onchain API `GET /onchain/networks/solana/tokens/{address}?include=top_pools` for token snapshots and `GET /onchain/search/pools?network=solana&query=...` for name and ticker lookup.
- Use the documented Demo API host and `x-cg-demo-api-key` header by default. An explicit `COINGECKO_API_PLAN=pro` setting switches to the Pro host and `x-cg-pro-api-key` header. The credential and plan are consumed only by the server adapter.
- Resolve full Solscan `/token/{mint}` and GeckoTerminal `/tokens/{mint}` HTTPS links only for those allowlisted hosts; reject non-HTTPS URLs, credentials, and custom ports for address extraction. Other input remains a name/ticker query.
- Keep the adapter behind the provider-neutral `TokenMarketDataProvider` domain interface. Use built-in `fetch` plus Zod response validation; do not add a CoinGecko SDK or another service dependency.
- Preserve unavailable provider values as `null`. In particular, do not substitute FDV for missing market cap. The token endpoint's `total_reserve_in_usd` is token-side reserves across pools, so the UI labels it separately from a pool's full `reserve_in_usd`. Report provider data and retrieval time as source metadata.
- Local demo authentication selects a fixed in-repository fixture provider without making a network request. The UI labels every fixture snapshot as synthetic and illustrative. The fixture only answers its own sample token query.

## Consequences

This milestone can demonstrate token lookup and market/pool data without credentials by using local demo mode. Telegram-authenticated research requires the configured CoinGecko API key. The API adapter can be replaced by another provider without changing route or UI contracts.

Holder concentration, token authorities, pool security heuristics, deterministic risk scores, AI interpretation, historical charting, and trade execution are outside this milestone. The CoinGecko Onchain API does not itself verify every token market-cap value; missing and unverified values remain unavailable.

## References

- [CoinGecko Token Data by Token Address](https://docs.coingecko.com/demo/reference/token-data-contract-address)
- [CoinGecko Search Pools & Tokens](https://docs.coingecko.com/demo/reference/search-pools)
- [CoinGecko API troubleshooting guidance for long-tail tokens](https://www.coingecko.com/learn/coingecko-api-troubleshooting-guide-and-solutions)
