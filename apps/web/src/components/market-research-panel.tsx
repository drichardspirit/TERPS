"use client";

import { type TokenResearchResponse, tokenResearchResponseSchema } from "@longtail/schemas/tokens";
import { useState } from "react";
import { RiskReportPanel } from "./risk-report-panel";

type Props = { readonly demoMode: boolean };

function formatUsd(value: number | null, compact = false): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: compact ? 2 : 8,
  }).format(value);
}

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatRetrievedAt(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(new Date(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function requestResearch(query: string): Promise<TokenResearchResponse> {
  const response = await fetch("/api/v1/tokens/research", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  let payload: unknown;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    throw new Error("LongTail returned an unreadable market data response.");
  }
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === "string" ? payload.error : null;
    throw new Error(message ?? "LongTail could not retrieve market data.");
  }
  const parsed = tokenResearchResponseSchema.safeParse(payload);
  if (!parsed.success) throw new Error("LongTail returned an invalid market data response.");
  return parsed.data;
}

export function MarketResearchPanel({ demoMode }: Props): React.JSX.Element {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<TokenResearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performSearch = async (searchQuery: string, loadFirst = false): Promise<void> => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const searchResult = await requestResearch(searchQuery);
      if (loadFirst && searchResult.kind === "search" && searchResult.results[0]) {
        setQuery(searchResult.results[0].address);
        setResult(await requestResearch(searchResult.results[0].address));
      } else {
        setResult(searchResult);
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "LongTail could not retrieve market data.",
      );
    } finally {
      setBusy(false);
    }
  };

  const token = result?.kind === "token" ? result.token : null;
  const riskReport = result?.kind === "token" ? result.risk : null;
  const candidates = result?.kind === "search" ? result.results : [];

  return (
    <section className="market-research-panel" aria-labelledby="market-research-title">
      <div className="research-panel-heading">
        <div>
          <p className="eyebrow">02 / MARKET INTELLIGENCE</p>
          <h2 id="market-research-title">Research a Solana token</h2>
          <p className="research-panel-copy">
            Look up a mint address, ticker, or token name to review provider-reported market data.
          </p>
        </div>
        <span className="research-network-label">SOLANA</span>
      </div>

      <form
        className="research-search-form"
        onSubmit={(event) => {
          event.preventDefault();
          void performSearch(query.trim());
        }}
      >
        <label className="visually-hidden" htmlFor="token-query">
          Solana token address, name, or ticker
        </label>
        <input
          id="token-query"
          autoComplete="off"
          maxLength={100}
          placeholder="Paste a token address, name, or ticker"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button className="button button-primary" type="submit" disabled={busy || !query.trim()}>
          {busy ? "Searching…" : "Research token"}
        </button>
      </form>

      {demoMode && (
        <div className="demo-fixture-action">
          <span>Local demo uses a fixed, synthetic market snapshot.</span>
          <button
            className="text-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setQuery("TAIL");
              void performSearch("TAIL", true);
            }}
          >
            Load demo fixture
          </button>
        </div>
      )}

      {error && (
        <p className="research-message research-error" role="alert">
          {error}
        </p>
      )}

      {result?.kind === "search" && (
        <div className="research-results" aria-live="polite">
          <div className="research-results-heading">
            <span>
              {candidates.length
                ? `${candidates.length} matching pool${candidates.length === 1 ? "" : "s"}`
                : "No matching Solana market data"}
            </span>
            <span className="research-source-label">
              {result.source === "demo-fixture" ? "DEMO FIXTURE" : "COINGECKO"}
            </span>
          </div>
          {candidates.map((candidate) => (
            <button
              className="research-candidate"
              key={`${candidate.address}:${candidate.poolAddress}`}
              type="button"
              disabled={busy}
              onClick={() => {
                setQuery(candidate.address);
                void performSearch(candidate.address);
              }}
            >
              <span className="candidate-token">
                <strong>{candidate.name}</strong>
                <span className="candidate-address">
                  {candidate.symbol} · {candidate.address}
                </span>
              </span>
              <span className="candidate-pool">
                {candidate.poolName} · {candidate.dexName ?? "DEX unavailable"}
              </span>
              <span className="candidate-market">
                {formatUsd(candidate.priceUsd)}
                <small>{formatUsd(candidate.liquidityUsd, true)} liquidity</small>
              </span>
            </button>
          ))}
        </div>
      )}

      {token && (
        <article className="token-snapshot" aria-live="polite">
          <div className="snapshot-heading">
            <div className="snapshot-identity">
              <div>
                <p className="eyebrow">
                  {token.source === "demo-fixture"
                    ? "DEMO FIXTURE · ILLUSTRATIVE DATA"
                    : "COINGECKO ONCHAIN DATA"}
                </p>
                <h3>
                  {token.token.name} <span className="token-symbol">{token.token.symbol}</span>
                </h3>
                <code>{token.token.address}</code>
              </div>
            </div>
            <span className="snapshot-network">SOLANA</span>
          </div>

          <dl className="snapshot-metrics">
            <div>
              <dt>Price</dt>
              <dd>{formatUsd(token.market.priceUsd)}</dd>
            </div>
            <div>
              <dt>Market cap</dt>
              <dd>{formatUsd(token.market.marketCapUsd, true)}</dd>
            </div>
            <div>
              <dt>FDV</dt>
              <dd>{formatUsd(token.market.fdvUsd, true)}</dd>
            </div>
            <div>
              <dt>24h volume</dt>
              <dd>{formatUsd(token.market.volume24hUsd, true)}</dd>
            </div>
            <div>
              <dt>Token-side reserves</dt>
              <dd>{formatUsd(token.market.liquidityUsd, true)}</dd>
            </div>
            <div>
              <dt>24h price change · top pool</dt>
              <dd
                className={
                  token.market.priceChange24hPct !== null && token.market.priceChange24hPct < 0
                    ? "metric-negative"
                    : ""
                }
              >
                {formatPercent(token.market.priceChange24hPct)}
              </dd>
            </div>
          </dl>

          {riskReport && <RiskReportPanel report={riskReport} />}

          <div className="pool-section">
            <div className="pool-section-heading">
              <h4>Top liquidity pools</h4>
              <span className="pool-count">{token.pools.length} returned</span>
            </div>
            {token.pools.length ? (
              <div className="pool-list">
                {token.pools.map((pool) => (
                  <div className="pool-row" key={pool.address}>
                    <div>
                      <strong>{pool.name}</strong>
                      <span className="pool-meta">
                        {pool.dexName ?? "DEX unavailable"} · {pool.address}
                      </span>
                    </div>
                    <div>
                      <strong>{formatUsd(pool.liquidityUsd, true)}</strong>
                      <span className="pool-meta">Pool liquidity</span>
                    </div>
                    <div>
                      <strong>{formatUsd(pool.volume24hUsd, true)}</strong>
                      <span className="pool-meta">24h volume</span>
                    </div>
                    <div>
                      <strong>
                        {pool.createdAt
                          ? new Date(pool.createdAt).toLocaleDateString("en-US", {
                              timeZone: "UTC",
                            })
                          : "—"}
                      </strong>
                      <span className="pool-meta">Pool created</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-pools">No pool detail was returned by the provider.</p>
            )}
          </div>

          <p className="snapshot-source">
            {token.source === "demo-fixture"
              ? "Synthetic demo values only. No live market request was made."
              : `Source: CoinGecko Onchain API · Retrieved ${formatRetrievedAt(token.retrievedAt)} · Missing provider values are shown as unavailable.`}
          </p>
        </article>
      )}
    </section>
  );
}
