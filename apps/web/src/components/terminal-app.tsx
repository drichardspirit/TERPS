"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MarketResearchPanel } from "./market-research-panel";
import { useMiniApp } from "./mini-app-provider";
import { PaperPanel } from "./paper-panel";

type AuthUser = {
  id: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  provider: "telegram" | "local-demo";
};

type SessionResponse = {
  authenticated: boolean;
  session: { user: AuthUser; expiresAt: string } | null;
  localAuthAvailable: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function parseSessionResponse(response: Response): Promise<SessionResponse> {
  const payload: unknown = await response.json();
  if (
    !response.ok ||
    !isRecord(payload) ||
    typeof payload.authenticated !== "boolean" ||
    typeof payload.localAuthAvailable !== "boolean"
  ) {
    throw new Error("TERPS could not verify the session. Please try again.");
  }

  if (payload.session === null) {
    return { authenticated: false, session: null, localAuthAvailable: payload.localAuthAvailable };
  }
  if (!isRecord(payload.session) || !isRecord(payload.session.user)) {
    throw new Error("TERPS returned an invalid session response.");
  }
  const { user, expiresAt } = payload.session;
  if (
    typeof user.id !== "string" ||
    typeof user.firstName !== "string" ||
    !(user.lastName === null || typeof user.lastName === "string") ||
    !(user.username === null || typeof user.username === "string") ||
    !(user.provider === "telegram" || user.provider === "local-demo") ||
    typeof expiresAt !== "string"
  ) {
    throw new Error("TERPS returned an invalid session response.");
  }
  return {
    authenticated: payload.authenticated,
    session: {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        provider: user.provider,
      },
      expiresAt,
    },
    localAuthAvailable: payload.localAuthAvailable,
  };
}

async function postAuth(endpoint: string, body?: { initData: string }): Promise<SessionResponse> {
  const response = await fetch(endpoint, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    ...(body
      ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
  return parseSessionResponse(response);
}

function BrandMark(): React.JSX.Element {
  return (
    <span className="brand-mark" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

function Arrow(): React.JSX.Element {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="arrow-icon">
      <path d="M4 12 12 4M5 4h7v7" />
    </svg>
  );
}

function Navigation({ mobile = false, active }: { mobile?: boolean; active: string }) {
  return (
    <nav
      className={mobile ? "mobile-navigation" : "side-navigation"}
      aria-label={mobile ? "Mobile navigation" : "Main navigation"}
    >
      {[
        ["workspace", "Research", "M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0"],
        ["protocol-status", "Paper Perps", "M12 2l10 6-10 6L2 8Z M2 12l10 6 10-6 M2 16l10 6 10-6"],
        [
          "system-intelligence",
          "About",
          "M12 11v5 M12 7v1 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
        ],
      ].map(([id, label, path]) => (
        <a key={id} href={"#" + id} aria-current={active === id ? "location" : undefined}>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d={path} />
          </svg>
          {label}
        </a>
      ))}
    </nav>
  );
}
type TerminalAppProps = { readonly initialResearchQuery?: string };

export function TerminalApp({ initialResearchQuery }: TerminalAppProps): React.JSX.Element {
  const { isTelegram, initData } = useMiniApp();
  const startedInitDataAuth = useRef(false);
  const [session, setSession] = useState<SessionResponse["session"]>(null);
  const [localAuthAvailable, setLocalAuthAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [demoPreview, setDemoPreview] = useState(false);

  const refreshSession = useCallback(async (): Promise<SessionResponse> => {
    const response = await fetch("/api/v1/auth/session", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseSessionResponse(response);
  }, []);

  const applySession = useCallback((result: SessionResponse): void => {
    setSession(result.session);
    setLocalAuthAvailable(result.localAuthAvailable);
    setMessage(null);
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrap = async (): Promise<void> => {
      try {
        const result = await refreshSession();
        if (!active) return;
        applySession(result);
        if (result.authenticated || !initData || startedInitDataAuth.current) return;
        startedInitDataAuth.current = true;
        setWorking(true);
        try {
          applySession(await postAuth("/api/v1/auth/telegram", { initData }));
        } catch {
          setMessage(
            "Telegram sign-in could not be completed. Close and reopen TERPS to refresh your session.",
          );
        } finally {
          if (active) setWorking(false);
        }
      } catch {
        if (active)
          setMessage("TERPS could not reach the session service. Check your connection and retry.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [applySession, initData, refreshSession]);

  const handleDemoLogin = async (): Promise<void> => {
    setWorking(true);
    setMessage(null);
    try {
      applySession(await postAuth("/api/v1/auth/local"));
    } catch {
      setMessage(
        "Demo mode is unavailable. Confirm local authentication is enabled on this development server.",
      );
    } finally {
      setWorking(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    setWorking(true);
    setMessage(null);
    try {
      const response = await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("logout failed");
      setSession(null);
    } catch {
      setMessage("TERPS could not end the session. Please try again.");
    } finally {
      setWorking(false);
    }
  };

  const openDemoPreview = (): void => {
    setDemoPreview(true);
    requestAnimationFrame(() => {
      document.getElementById("research-workspace")?.scrollIntoView({ behavior: "smooth" });
    });
  };

  const [active, setActive] = useState("workspace");
  useEffect(() => {
    const sync = () => setActive(location.hash.slice(1) || "workspace");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (active === "protocol-status" && session) document.getElementById(active)?.scrollIntoView();
  }, [active, session]);
  const displayName = session?.user.firstName ?? "Guest";
  const isPublicDemo = session === null && demoPreview;

  return (
    <div className="terminal-layout" id="workspace">
      <div className="terminal-content">
        <header className="topbar">
          <div className="mobile-brand brand-lockup">
            <BrandMark />
            <span>TERPS</span>
          </div>
          <Navigation active={active} />
          <div className="topbar-actions">
            <div className="wallet-status" title="Solana research and virtual trading">
              <span className="wallet-status-dot" />
              {active === "protocol-status" ? "Simulation" : "Solana"}
            </div>
            <div className="profile-chip">
              <span className="profile-avatar">
                {session ? displayName.slice(0, 1).toUpperCase() : "G"}
              </span>
              <span className="profile-name">{session ? displayName : "Guest"}</span>
            </div>
          </div>
        </header>

        <main className="workspace-main">
          {!session && !isPublicDemo && (
            <section className="welcome-section">
              <p className="eyebrow">Solana token research</p>
              <h1>
                Read the signal. <span>Respect the risk.</span>
              </h1>
              <p>
                Explore liquidity, volume and risk with CoinGecko data. Ask TERPS in Telegram for a
                plain-language explanation.
              </p>
            </section>
          )}
          {!isPublicDemo && (
            <section
              className={session || isPublicDemo ? "account" : "access-panel"}
              aria-labelledby="access-title"
            >
              <div className="access-panel-body">
                <div className="access-copy">
                  <div className="access-icon" aria-hidden="true">
                    <span className="access-glyph" />
                  </div>
                  <div>
                    <h2 id="access-title">
                      {session ? `Welcome, ${displayName}` : "Explore TERPS"}
                    </h2>
                    <p>
                      {session
                        ? session.user.provider === "local-demo"
                          ? "Local session with synthetic data."
                          : "Your Telegram identity is verified. Your private workspace is ready."
                        : isTelegram
                          ? "Your Telegram session will be verified securely before TERPS opens your workspace."
                          : "Inspect a sample market and its risk factors."}
                    </p>
                  </div>
                </div>
                <div className="access-actions">
                  {session ? (
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => void handleLogout()}
                      disabled={working}
                    >
                      {working ? "Working…" : "Sign out"}
                    </button>
                  ) : (
                    <div className="guest-access-actions">
                      <button
                        className="button button-primary"
                        type="button"
                        onClick={openDemoPreview}
                        disabled={loading || working}
                      >
                        Explore sample report
                        <Arrow />
                      </button>
                      {localAuthAvailable && (
                        <button
                          className="button button-secondary"
                          type="button"
                          onClick={() => void handleDemoLogin()}
                          disabled={loading || working}
                        >
                          {working ? "Opening demo…" : "Enter local demo session"}
                        </button>
                      )}
                      <span className="access-hint">
                        {loading
                          ? "Checking Telegram session"
                          : isTelegram
                            ? "Live research requires a verified Telegram session."
                            : "Live research is available from the TERPS Telegram Mini App."}
                      </span>
                    </div>
                  )}
                  {session?.user.provider === "local-demo" && (
                    <span className="demo-label">DEMO SESSION · LOCAL ONLY</span>
                  )}
                </div>
              </div>
              {!session && (
                <div className="access-panel-footer">
                  <span className="assurance-item">
                    <span className="mini-check">✓</span>Server-verified identity
                  </span>
                  <span className="assurance-item">
                    <span className="mini-check">✓</span>No wallet required for research
                  </span>
                  <span className="assurance-item">
                    <span className="mini-check">✓</span>Risk scoring stays deterministic
                  </span>
                </div>
              )}
              {message && (
                <p className="inline-message" role="alert">
                  {message}
                </p>
              )}
            </section>
          )}

          {session || isPublicDemo ? (
            <div id="research-workspace" className="research-workspace-anchor">
              {isPublicDemo && (
                <div className="public-demo-heading">
                  <span className="demo-mode-badge">Sample report</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setDemoPreview(false)}
                  >
                    Exit sample ×
                  </button>
                </div>
              )}
              <MarketResearchPanel
                demoMode={isPublicDemo || session?.user.provider === "local-demo"}
                {...(session && initialResearchQuery ? { initialQuery: initialResearchQuery } : {})}
              />
            </div>
          ) : null}

          <section
            id="system-intelligence"
            className="intelligence-section"
            aria-labelledby="intelligence-title"
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">THE TERPS RESEARCH STACK</p>
                <h2 id="intelligence-title">How TERPS works</h2>
              </div>
              <span className="status-tag">SOLANA</span>
            </div>
            <div className="intelligence-grid">
              <article className="intelligence-card intelligence-card-market">
                <span className="intelligence-index">01 / MARKET DATA</span>
                <div className="intelligence-icon" aria-hidden="true">
                  ↗
                </div>
                <h3>CoinGecko Onchain</h3>
                <p>
                  Solana token and pool discovery with prices, liquidity, volume, source
                  attribution, and retrieval time.
                </p>
                <a href="https://www.coingecko.com/en/api">Explore CoinGecko API ↗</a>
              </article>
              <article className="intelligence-card intelligence-card-risk">
                <span className="intelligence-index">02 / DETERMINISTIC RISK</span>
                <div className="intelligence-icon" aria-hidden="true">
                  ⌁
                </div>
                <h3>Risk scoring</h3>
                <p>
                  A versioned risk engine scores available evidence and shows missing signals. AI
                  cannot calculate or change the score.
                </p>
                <details>
                  <summary>How scores work</summary>Higher scores indicate greater risk. Missing or
                  stale evidence adds uncertainty. Open a report to inspect weights and thresholds.
                </details>
              </article>
              <article className="intelligence-card intelligence-card-ai">
                <span className="intelligence-index">03 / AI INTERPRETATION</span>
                <div className="intelligence-icon" aria-hidden="true">
                  ✳
                </div>
                <h3>Telegram assistant</h3>
                <p>
                  The assistant can explain a market snapshot in plain language. It must distinguish
                  observed data from interpretation and cannot trade.
                </p>
                <details>
                  <summary>Ask in Telegram</summary>Send a mint to the TERPS bot, then ask “Why did
                  it move?” Groq can summarize the available evidence.
                </details>
              </article>
            </div>
          </section>

          <p className="stack">
            Built with Next.js, TypeScript and Supabase for the Telegram Mini App. Groq powers AI
            explanations when enabled.
          </p>

          <section
            id="protocol-status"
            className={
              active === "protocol-status" && session?.user.provider === "telegram"
                ? "paper-wrapper"
                : "protocol-preview"
            }
            aria-labelledby="protocol-title"
          >
            {session?.user.provider === "telegram" && active === "protocol-status" ? (
              <PaperPanel key={session.user.id} />
            ) : (
              <>
                <div className="protocol-copy">
                  <p className="eyebrow">PAPER PERPS</p>
                  <h2 id="protocol-title">Practice on SOL-PERP</h2>
                  <p>
                    Use virtual USDC and CoinGecko reference prices to explore isolated margin,
                    leverage and risk limits in Telegram.
                  </p>
                  {session?.user.provider === "telegram" ? (
                    <a className="button button-primary" href="#protocol-status">
                      Open SOL-PERP sandbox
                    </a>
                  ) : (
                    <a className="button button-primary" href="https://t.me/theterpsbot">
                      Open Telegram and tap Menu
                    </a>
                  )}
                </div>
                <div className="protocol-status-card">
                  <span className="protocol-orbit" aria-hidden="true">
                    ◇
                  </span>
                  <span className="protocol-label">PAPER TRADING</span>
                  <strong>10,000 virtual USDC to start</strong>
                  <span className="protocol-warning">Simulation only · No real collateral</span>
                </div>
              </>
            )}
          </section>

          <footer className="workspace-footer">
            <span>
              TERPS <span className="footer-separator">/</span>{" "}
              <a href="https://github.com/drichardspirit/TERPS">GitHub ↗</a>
            </span>
            <span className="footer-disclaimer">
              Risk controls are informational and are not financial advice.
            </span>
          </footer>
        </main>
      </div>
      <Navigation mobile active={active} />
    </div>
  );
}
