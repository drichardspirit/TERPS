import type { TokenMarketData } from "@terps/schemas/tokens";
import { useEffect, useState } from "react";

type Point = { time: number; price: number };
export function dollars(price: number) {
  return price.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumSignificantDigits: 7,
    minimumFractionDigits: 2,
  });
}

export function MarketChart({ token }: { token: TokenMarketData }) {
  const [history, setHistory] = useState<Point[] | null>(null);
  const [hours, setHours] = useState(24);
  const [cursor, setCursor] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const address = token.token.address;
  const sample = token.source === "demo-fixture";
  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    void fetch("/api/v1/tokens/research?view=hourly", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: address }),
      signal: controller.signal,
      cache: retry ? "reload" : "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const points: unknown = await response.json();
        if (
          !Array.isArray(points) ||
          !points.every(
            (p: Point) => p && Number.isFinite(p.time) && Number.isFinite(p.price) && p.price > 0,
          )
        )
          throw new Error();
        if (!controller.signal.aborted) setHistory(points as Point[]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistory([]);
      });
    return () => controller.abort();
  }, [sample, address, retry]);

  if (sample) {
    const pool = token.pools[0];
    if (!pool) return null;
    const rows = [
      ["Pool liquidity", pool.liquidityUsd],
      ["24h volume", pool.volume24hUsd],
    ] as const;
    const max = Math.max(1, ...rows.map(([, v]) => v ?? 0));
    return (
      <div className="pool-chart">
        <strong>Top pool · sample data</strong>
        {rows.map(([label, v]) => (
          <div key={label}>
            {label}
            <b>{v === null ? "Unavailable" : dollars(v)}</b>
            <div className="risk-coverage-track">
              <span style={{ width: (100 * (v ?? 0)) / max + "%" }} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (history === null) return <p role="status">Loading hourly prices…</p>;
  const end = Math.floor(Date.now() / 3600000) * 3600;
  const points = history.filter((p) => p.time > end - hours * 3600);
  const low = Math.min(...points.map((p) => p.price));
  const high = Math.max(...points.map((p) => p.price));
  const first = points[0];
  const last = points.at(-1);
  const focus = points[cursor ?? -1] ?? last;
  const x = (p: Point) => 4 + 592 * (1 - (end - p.time) / 3600 / (hours - 1));
  const y = (p: Point) => (high === low ? 80 : 148 - (136 * (p.price - low)) / (high - low));
  const segments: Point[][] = [];
  for (const point of points) {
    const prev = segments.at(-1);
    if (prev && prev.at(-1)?.time === point.time - 3600) prev.push(point);
    else segments.push([point]);
  }
  return (
    <div className="price-chart">
      <div className="chart-tools">
        <b>Hourly price · USD</b>
        {[24, 168].map((h) => (
          <button
            type="button"
            key={h}
            aria-pressed={hours === h}
            onClick={() => {
              setHours(h);
              setCursor(null);
            }}
          >
            {h === 24 ? "24H" : "7D"}
          </button>
        ))}
      </div>
      {first && last && focus && points.length > 1 ? (
        <div style={{ color: last.price < first.price ? "#bb4039" : "#008e58" }}>
          <output>
            {dollars(focus.price)} ·{" "}
            {new Date(focus.time * 1000).toISOString().slice(5, 16).replace("T", " ")} UTC
          </output>
          <div className="plot">
            <svg aria-hidden="true" viewBox="0 0 600 160" preserveAspectRatio="none">
              <defs>
                <linearGradient id="mint-fill" x2="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".28" />
                  <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[32, 80, 128].map((n) => (
                <path key={n} d={"M0 " + n + "h600"} stroke="#dbece5" strokeDasharray="5 6" />
              ))}
              {segments.map((group) => {
                const start = group[0],
                  finish = group.at(-1);
                if (!start || !finish) return null;
                if (start === finish)
                  return (
                    <circle
                      key={start.time}
                      cx={x(start)}
                      cy={y(start)}
                      r="3"
                      fill="currentColor"
                    />
                  );
                const line = "M" + group.map((p) => x(p) + " " + y(p)).join(" L");
                return (
                  <g key={start.time}>
                    <path d={line + " V160 H" + x(start) + " Z"} fill="url(#mint-fill)" />
                    <path
                      d={line}
                      stroke="currentColor"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </g>
                );
              })}
              <path d={"M" + x(focus) + " 0v160"} stroke="currentColor" strokeDasharray="4 4" />
              <circle
                cx={x(focus)}
                cy={y(focus)}
                r="5"
                fill="currentColor"
                stroke="white"
                strokeWidth="2"
              />
            </svg>
            <input
              type="range"
              aria-label="Inspect hourly price"
              aria-valuetext={
                dollars(focus.price) + " " + new Date(focus.time * 1000).toUTCString()
              }
              min={0}
              max={hours - 1}
              value={hours - 1 - (end - focus.time) / 3600}
              onChange={(e) => {
                const time = end - (hours - 1 - Number(e.target.value)) * 3600;
                setCursor(
                  points.indexOf(
                    points.reduce((a, b) =>
                      Math.abs(a.time - time) < Math.abs(b.time - time) ? a : b,
                    ),
                  ),
                );
              }}
            />
          </div>
          <div className="chart-range">
            <span>Low {dollars(low)}</span>
            <span>High {dollars(high)}</span>
          </div>
        </div>
      ) : (
        <p>
          Insufficient price history for this range.{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setHistory(null);
              setRetry(retry + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      <small>Powered by CoinGecko API · Hourly closes, current hour provisional</small>
    </div>
  );
}
