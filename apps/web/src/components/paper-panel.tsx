"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  markPosition,
  type Order,
  openingTerms,
  type PaperView,
  type Side,
  units,
  usd,
} from "@/lib/paper";
export function PaperPanel() {
  const [view, setView] = useState<PaperView>();
  const [error, setError] = useState("");
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<Side>("long");
  const [margin, setMargin] = useState("50");
  const [leverage, setLeverage] = useState(1);
  const [preview, setPreview] = useState<Extract<Order, { action: "open" }>>();
  const send = useCallback(async (order: Order = { action: "refresh" }) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(order),
        signal: AbortSignal.timeout(16000),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Refresh your portfolio.");
        setView(undefined);
        return;
      }
      setView(data);
      setLeverage((l) => Math.min(l, data.quote?.limit || 1));
    } catch {
      setView(undefined);
      setError("Connection interrupted. Refresh to verify your order.");
    } finally {
      setPreview(undefined);
      lock.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void send();
  }, [send]);
  useEffect(() => {
    if (preview) return;
    const timer = setInterval(() => {
      if (!document.hidden) void send();
    }, 60000);
    return () => clearInterval(timer);
  }, [send, preview]);
  const q = view?.quote;
  const price = BigInt(q?.price ?? 0);
  let amount = 0n;
  try {
    amount = units(margin);
  } catch {}
  const calc =
    price && amount >= 1000000n
      ? markPosition(
          {
            ...openingTerms(amount, leverage),
            side,
            margin: String(amount),
            leverage,
            entry: String(price),
            opened: 0,
            id: "",
          },
          price,
          0,
        )
      : null;
  const used = view?.positions.reduce((s, p) => s + BigInt(p.margin), 0n) ?? 0n;
  const net = view?.positions.reduce((s, p) => s + BigInt(p.mark?.net ?? 0), 0n) ?? 0n;
  return (
    <div className="paper">
      <div className="section-heading">
        <h2 id="protocol-title">Perps sandbox</h2>
        <span className="status-tag">SIMULATION · PAPER TRADING</span>
      </div>
      <p>Virtual USDC only. No wallet, deposits or real orders.</p>
      {error && (
        <p role="alert" className="research-error">
          {error}
        </p>
      )}
      <button className="text-button" disabled={busy} type="button" onClick={() => void send()}>
        {busy ? "Updating…" : "Refresh portfolio ↻"}
      </button>
      {view && (
        <>
          <dl className="snapshot-metrics">
            {[
              ["Available", usd(view.cash)],
              ["Used margin", usd(used)],
              ["Realized net", usd(view.realized)],
              ["Open net", q ? usd(net) : "Paused"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="paper-grid">
            <section className="risk-report">
              <label>
                Market
                <select>
                  <option>SOL-PERP · SOL/USD</option>
                </select>
              </label>
              {q ? (
                <>
                  <h3>${usd(price)}</h3>
                  <p>CoinGecko · updated {new Date(q.at).toLocaleString()}</p>
                  <p>
                    TERPS risk {q.score ?? "—"} · {q.band} · {q.limit}× max
                  </p>
                  {q.score !== null && (
                    <p>
                      Wrapped SOL · {q.coverage}% evidence coverage · v{q.version}
                    </p>
                  )}
                  {q.band === "high" && (
                    <p className="risk-demo-notice">High risk. Leverage amplifies losses.</p>
                  )}
                </>
              ) : (
                <p>Price unavailable or stale. Settlement paused.</p>
              )}
              {!q?.limit && (
                <p role="status">Opening disabled until pricing and risk checks pass.</p>
              )}
              <fieldset disabled={busy || !!preview || !q?.limit}>
                <div className="paper-sides">
                  {(["long", "short"] as const).map((d) => (
                    <button
                      type="button"
                      key={d}
                      className={side === d ? "button button-primary" : "button"}
                      aria-pressed={side === d}
                      onClick={() => setSide(d)}
                    >
                      {d.toUpperCase()}
                    </button>
                  ))}
                </div>
                <label>
                  Margin · virtual USDC
                  <input
                    inputMode="decimal"
                    value={margin}
                    onChange={(e) => setMargin(e.target.value)}
                  />
                </label>
                <label>
                  Leverage
                  <select value={leverage} onChange={(e) => setLeverage(Number(e.target.value))}>
                    {Array.from({ length: q?.limit || 1 }, (_, i) => i + 1).map((multiple) => (
                      <option key={multiple} value={multiple}>
                        {multiple}×
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>
              {!preview ? (
                <button
                  type="button"
                  className="button button-primary"
                  disabled={
                    !calc || busy || !q?.limit || amount + BigInt(calc.entryFee) > BigInt(view.cash)
                  }
                  onClick={() =>
                    setPreview({
                      action: "open",
                      id: crypto.randomUUID(),
                      side,
                      margin,
                      leverage,
                      limit: String(price),
                    })
                  }
                >
                  Preview position
                </button>
              ) : (
                calc && (
                  <div aria-live="polite">
                    <h4>
                      {side.toUpperCase()} · {leverage}× isolated
                    </h4>
                    <p>
                      Entry ${usd(price)} · Margin {margin} · Exposure {usd(calc.notional)} USDC
                    </p>
                    <p>
                      {Number(calc.quantity) / 1e9} SOL · Entry fee {usd(calc.entryFee)} ·
                      Maintenance {usd(calc.maintenance)}
                    </p>
                    <p>Estimated liquidation ${usd(calc.liquidation)} before funding</p>
                    <button
                      className="button button-primary"
                      type="button"
                      disabled={busy}
                      onClick={() => void send(preview)}
                    >
                      Confirm paper order
                    </button>
                    <button
                      className="button"
                      type="button"
                      disabled={busy}
                      onClick={() => setPreview(undefined)}
                    >
                      Cancel
                    </button>
                  </div>
                )
              )}
              {!amount || amount < 1000000n ? (
                <p>Enter at least 1 USDC with up to six decimals.</p>
              ) : calc && amount + BigInt(calc.entryFee) > BigInt(view.cash) ? (
                <p>Insufficient virtual USDC including fees.</p>
              ) : null}
              <details>
                <summary>Simulation rules</summary>Each side costs 0.05% of exposure. Both sides pay
                simulated funding of 0.01% per eight hours, prorated. Maintenance is 0.5% of entry
                exposure. Checks run on refresh and orders, not continuously. Closing uses the
                latest fresh mark. Losses stop at isolated margin plus the entry fee.
              </details>
            </section>
            <section className="risk-report">
              <h3>Open positions ({view.positions.length})</h3>
              {!view.positions.length && <p>No positions yet.</p>}
              {view.positions.map((p) => (
                <article key={p.id}>
                  <strong>
                    SOL · {p.side.toUpperCase()} {p.leverage}×
                  </strong>
                  <p>
                    Entry ${usd(p.entry)} · Margin {usd(p.margin)}
                  </p>
                  {p.mark && (
                    <>
                      <p>
                        Gross PnL {usd(p.mark.gross)} · Net {usd(p.mark.net)}
                      </p>
                      <p>
                        Funding {usd(p.mark.funding)} · Est. liquidation ${usd(p.mark.liquidation)}
                      </p>
                    </>
                  )}
                  <button
                    className="button"
                    disabled={busy || !p.mark || !!preview}
                    type="button"
                    onClick={() => void send({ action: "close", id: p.id })}
                  >
                    Close at updated mark
                  </button>
                </article>
              ))}
              <h3>Recent history</h3>
              {view.history.map((e) => (
                <article key={e.kind + e.details.id}>
                  <strong>
                    {e.kind} {e.details.side} · {usd(e.amount)} USDC
                  </strong>
                  <p>{new Date(e.at).toLocaleString()}</p>
                  {e.details.entryFee && (
                    <p>
                      Entry ${usd(e.details.entry ?? "0")} · Fee {usd(e.details.entryFee)}
                    </p>
                  )}
                  {e.details.net && (
                    <p>
                      Exit ${usd(e.details.price ?? "0")} · Exit fee {usd(e.details.exitFee ?? "0")}{" "}
                      · Funding {usd(e.details.funding ?? "0")} · Realized net {usd(e.details.net)}
                    </p>
                  )}
                </article>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
