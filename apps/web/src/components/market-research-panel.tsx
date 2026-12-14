"use client";

import { type TokenResearchResponse, tokenResearchResponseSchema } from "@terps/schemas/tokens";
import { useCallback, useEffect, useRef, useState } from "react";
import { dollars, MarketChart } from "./market-chart";
import { RiskReportPanel } from "./risk-report-panel";

type Props = { readonly demoMode: boolean; readonly initialQuery?: string };

const demoResearchCases = [
  {
    query: "EMBER",
    name: "Ember",
    symbol: "EMBER",
    scenario: "New pool · short history",
    summary: "Young pool, modest depth, and a sharp 24-hour move.",
  },
  {
    query: "WISP",
    name: "Wisp",
    symbol: "WISP",
    scenario: "Deeper pool · lower turnover",
    summary: "More established sample market with deeper liquidity.",
  },
  {
    query: "POLLEN",
    name: "Pollen",
    symbol: "POLLEN",
    scenario: "Volume spike · thin pool",
    summary: "Stressed sample with high turnover and limited depth.",
  },
] as const;

function formatUsd(value: number | null, compact = false): string {
  if (value === null) return "—";
  if (!compact) return dollars(value);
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

async function requestResearch(query: string, demoMode: boolean): Promise<TokenResearchResponse> {
  const response = await fetch(
    demoMode
      ? `/api/v1/demo/research?query=${encodeURIComponent(query)}`
      : "/api/v1/tokens/research",
    {
      method: demoMode ? "GET" : "POST",
      credentials: "same-origin",
      cache: "no-store",
      ...(demoMode
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ query }),
          }),
    },
  );
  let payload: unknown;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    throw new Error("TERPS returned an unreadable market data response.");
  }
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === "string" ? payload.error : null;
    throw new Error(message ?? "TERPS could not retrieve market data.");
  }
  const parsed = tokenResearchResponseSchema.safeParse(payload);
  if (!parsed.success) throw new Error("TERPS returned an invalid market data response.");
  return parsed.data;
}

export function MarketResearchPanel({ demoMode, initialQuery }: Props): React.JSX.Element {
  const [query, setQuery] = useState(initialQuery ?? "");
  const [result, setResult] = useState<TokenResearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedInitialQuery = useRef(false);

  const performSearch = useCallback(
    async (searchQuery: string, loadFirst = false): Promise<void> => {
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        const searchResult = await requestResearch(searchQuery, demoMode);
        if (loadFirst && searchResult.kind === "search" && searchResult.results[0]) {
          setResult(await requestResearch(searchResult.results[0].address, demoMode));
        } else {
          setResult(searchResult);
        }
      } catch (caught) {
        setError(
          caught instanceof Error ? caught.message : "TERPS could not retrieve market data.",
        );
      } finally {
        setBusy(false);
      }
    },
    [demoMode],
  );

  useEffect(() => {
    const normalized = initialQuery?.trim();
    if (!normalized || normalized.length > 100 || startedInitialQuery.current) return;
    startedInitialQuery.current = true;
    setQuery(normalized);
    void performSearch(normalized);
  }, [initialQuery, performSearch]);

  const token = result?.kind === "token" ? result.token : null;
  const riskReport = result?.kind === "token" ? result.risk : null;
  const candidates = result?.kind === "search" ? result.results : [];

  return (
    <section className="market-research-panel" aria-labelledby="market-research-title">
      <div className="research-panel-heading">
        <div>
          <p className="eyebrow">Research</p>
          <h2 id="market-research-title">Research a Solana token</h2>
          <p className="research-panel-copy">
            Search by mint, name or ticker for market data and risk factors.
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
          enterKeyHint="search"
          autoCapitalize="none"
          spellCheck={false}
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
        <aside className="demo-fixture-directory" aria-label="Illustrative demo research cases">
          <div className="demo-fixture-banner" role="note">
            <div className="demo-fixture-message">
              <span className="demo-fixture-mark" aria-hidden="true">
                i
              </span>
              <span>
                <strong>Sample markets</strong>
                <small>Choose a synthetic market to explore its risk profile.</small>
              </span>
            </div>
          </div>
          <div className="demo-preset-grid">
            {demoResearchCases.map((preset) => (
              <button
                className="demo-preset"
                key={preset.query}
                aria-pressed={query === preset.query}
                type="button"
                disabled={busy}
                aria-label={`Load illustrative ${preset.name} research case`}
                onClick={() => {
                  setQuery(preset.query);
                  void performSearch(preset.query, true);
                }}
              >
                <span className="demo-preset-symbol" aria-hidden="true">
                  {preset.symbol.slice(0, 1)}
                </span>
                <span className="demo-preset-content">
                  <span className="demo-preset-title">
                    <strong>{preset.name}</strong>
                    <small>{preset.symbol} · SAMPLE</small>
                  </span>
                  <span className="demo-preset-scenario">{preset.scenario}</span>
                  <span className="demo-preset-summary">{preset.summary}</span>
                </span>
                <span className="demo-preset-arrow" aria-hidden="true">
                  ↗
                </span>
              </button>
            ))}
          </div>
        </aside>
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
              {result.source === "demo-fixture" ? (
                "DEMO FIXTURE"
              ) : (
                <a
                  href="https://www.coingecko.com/en/api"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Powered by CoinGecko API
                </a>
              )}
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
          <div className="market-card">
            <div className="snapshot-heading">
              <div className="snapshot-identity">
                <div>
                  <p className="eyebrow">
                    {token.source === "demo-fixture"
                      ? "SAMPLE REPORT · SYNTHETIC DATA"
                      : "COINGECKO ONCHAIN DATA"}
                  </p>
                  <h3>
                    {token.token.name} <span className="token-symbol">{token.token.symbol}</span>
                  </h3>
                  <code>{token.token.address}</code>
                  {token.source === "demo-fixture" && (
                    <span className="synthetic-id-label">Synthetic ID · not a Solana mint</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => void performSearch(token.token.address)}
              >
                Refresh ↻
              </button>
            </div>
            <div className="quote">
              <strong>{formatUsd(token.market.priceUsd)}</strong>
              <span
                className={
                  (token.market.priceChange24hPct ?? 0) < 0 ? "metric-negative" : "metric-positive"
                }
              >
                {formatPercent(token.market.priceChange24hPct)} · 24h pool
              </span>
            </div>
            <MarketChart key={token.token.address} token={token} />{" "}
            <dl className="snapshot-metrics">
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
            </dl>
          </div>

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
            {token.source === "demo-fixture" ? (
              "Source: TERPS sample dataset · No live prices."
            ) : (
              <>
                <a
                  href="https://www.coingecko.com/en/api"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Powered by CoinGecko API
                </a>
                {` · Retrieved ${formatRetrievedAt(token.retrievedAt)} · Missing provider values are shown as unavailable.`}
              </>
            )}
          </p>
        </article>
      )}
    </section>
  );
}
