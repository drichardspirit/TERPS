"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MarketResearchPanel } from "./market-research-panel";
import { useMiniApp } from "./mini-app-provider";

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

function SideNavigation(): React.JSX.Element {
  return (
    <nav className="side-navigation" aria-label="Main navigation">
      <div className="brand-lockup">
        <BrandMark />
        <span>TERPS</span>
      </div>
      <p className="nav-caption">WORKSPACE</p>
      <a className="nav-link nav-link-active" href="#workspace" aria-current="page">
        <span className="nav-indicator" />
        Terminal<span className="nav-shortcut">⌘ 1</span>
      </a>
      <a className="nav-link" href="#system-intelligence">
        <span className="nav-glyph">⌕</span>How it works
      </a>
      <a className="nav-link" href="#protocol-status">
        <span className="nav-glyph">◇</span>Protocol status
      </a>
      <div className="nav-spacer" />
      <div className="sidebar-footnote">
        <span className="status-dot" />
        Risk first. Always.
      </div>
      <div className="sidebar-version">
        TERPS TERMINAL <span>0.1</span>
      </div>
    </nav>
  );
}

function OrbitIllustration(): React.JSX.Element {
  return (
    <div className="terminal-illustration" aria-hidden="true">
      <div className="orbit orbit-outer" />
      <div className="orbit orbit-inner" />
      <div className="orbit-core">
        <BrandMark />
      </div>
      <span className="orbit-point orbit-point-one" />
      <span className="orbit-point orbit-point-two" />
      <span className="orbit-point orbit-point-three" />
      <span className="orbit-label orbit-label-top">VERIFY</span>
      <span className="orbit-label orbit-label-side">ASSESS</span>
      <span className="orbit-label orbit-label-bottom">DECIDE</span>
    </div>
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

  const displayName = session?.user.firstName ?? "Guest";
  const isPublicDemo = session === null && demoPreview;

  return (
    <div className="terminal-layout" id="workspace">
      <SideNavigation />
      <div className="terminal-content">
        <header className="topbar">
          <div className="mobile-brand brand-lockup">
            <BrandMark />
            <span>TERPS</span>
          </div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>Terminal</strong>
          </div>
          <div className="topbar-actions">
            <div className="wallet-status" title="TERPS currently provides research only.">
              <span className="wallet-status-dot" />
              Research only
            </div>
            <div className="profile-chip">
              <span className="profile-avatar">
                {session ? displayName.slice(0, 1).toUpperCase() : "·"}
              </span>
              <span className="profile-name">{session ? displayName : "Guest"}</span>
            </div>
          </div>
        </header>

        <main className="workspace-main">
          <div className="page-kicker">
            <span className="kicker-line" />
            SOLANA RESEARCH TERMINAL
          </div>
          <section className="welcome-section" aria-labelledby="welcome-title">
            <div className="welcome-copy">
              <p className="eyebrow">A MORE INFORMED ENTRY POINT</p>
              <h1 id="welcome-title">
                Read the signal.
                <br />
                <span>Respect the risk.</span>
              </h1>
              <p className="welcome-description">
                Follow a token from CoinGecko Onchain market evidence to a transparent risk report.
                Ask the TERPS assistant for context in Telegram. No wallet or trade is required for
                research.
              </p>
            </div>
            <OrbitIllustration />
          </section>

          <section className="access-panel" aria-labelledby="access-title">
            <div className="access-panel-topline">
              <span>01 / ACCESS</span>
              <span>{isTelegram ? "TELEGRAM MINI APP" : "WEB PREVIEW"}</span>
            </div>
            <div className="access-panel-body">
              <div className="access-copy">
                <div className="access-icon" aria-hidden="true">
                  <span className="access-glyph" />
                </div>
                <div>
                  <h2 id="access-title">
                    {session ? `Welcome, ${displayName}` : "Start with a real research walkthrough"}
                  </h2>
                  <p>
                    {session
                      ? session.user.provider === "local-demo"
                        ? "You are in clearly labeled local demo mode. No wallet is connected or required."
                        : "Your Telegram identity is verified. Your private workspace is ready."
                      : isTelegram
                        ? "Your Telegram session will be verified securely before TERPS opens your workspace."
                        : "Explore the labeled sample now. Live CoinGecko research opens after verified Telegram sign-in."}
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
                      Explore synthetic demo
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
            {message && (
              <p className="inline-message" role="alert">
                {message}
              </p>
            )}
          </section>

          {session || isPublicDemo ? (
            <div id="research-workspace" className="research-workspace-anchor">
              {isPublicDemo && (
                <div className="public-demo-heading">
                  <span className="demo-mode-badge">SYNTHETIC · OFFLINE</span>
                  <span>No login, wallet, or live provider request</span>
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
                <h2 id="intelligence-title">Evidence first. Explanations second.</h2>
              </div>
              <span className="status-tag">RESEARCH MODE</span>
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
                <span className="intelligence-state">PROVIDER DATA · WHEN CONFIGURED</span>
              </article>
              <article className="intelligence-card intelligence-card-risk">
                <span className="intelligence-index">02 / DETERMINISTIC RISK</span>
                <div className="intelligence-icon" aria-hidden="true">
                  ⌁
                </div>
                <h3>One score. Every factor explained.</h3>
                <p>
                  A versioned risk engine scores available evidence and shows missing signals. AI
                  cannot calculate or change the score.
                </p>
                <span className="intelligence-state">RULES, NOT MODEL GUESSES</span>
              </article>
              <article className="intelligence-card intelligence-card-ai">
                <span className="intelligence-index">03 / AI INTERPRETATION</span>
                <div className="intelligence-icon" aria-hidden="true">
                  ✳
                </div>
                <h3>Ask better questions in Telegram</h3>
                <p>
                  The assistant can explain a market snapshot in plain language. It must distinguish
                  observed data from interpretation and cannot trade.
                </p>
                <span className="intelligence-state">BOT SETUP AND AI PROVIDER REQUIRED</span>
              </article>
            </div>
          </section>

          <section className="workflow-section" aria-labelledby="workflow-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">FROM ADDRESS TO UNDERSTANDING</p>
                <h2 id="workflow-title">A simple research workflow</h2>
              </div>
            </div>
            <ol className="workflow-steps">
              <li>
                <span className="workflow-step-index">01</span>
                <strong>Find the market</strong>
                <small>Paste a Solana mint, name, or ticker.</small>
              </li>
              <li>
                <span className="workflow-step-index">02</span>
                <strong>Check the evidence</strong>
                <small>Review pools, liquidity, volume, and timestamps.</small>
              </li>
              <li>
                <span className="workflow-step-index">03</span>
                <strong>Understand the risk</strong>
                <small>See which factors are scored or still unknown.</small>
              </li>
              <li>
                <span className="workflow-step-index">04</span>
                <strong>Ask TERPS</strong>
                <small>Use Telegram for a plain-language explanation.</small>
              </li>
            </ol>
          </section>

          <section
            id="protocol-status"
            className="protocol-preview"
            aria-labelledby="protocol-title"
          >
            <div className="protocol-copy">
              <p className="eyebrow">THE LONGER-TERM DIRECTION</p>
              <h2 id="protocol-title">TERPS-owned Solana perpetuals</h2>
              <p>
                SOL-PERP is the planned first market. The custom Anchor program is still a
                development scaffold: there is no deployed market, executable trading, or real
                collateral.
              </p>
            </div>
            <div className="protocol-status-card">
              <span className="protocol-orbit" aria-hidden="true">
                ◇
              </span>
              <span className="protocol-label">PROTOCOL STATUS</span>
              <strong>Design + local scaffold</strong>
              <span className="protocol-warning">TRADING NOT AVAILABLE</span>
            </div>
          </section>

          <section className="principles-grid" aria-label="TERPS principles">
            <article className="principle-card">
              <span className="principle-index">01</span>
              <div className="principle-symbol verified-symbol" aria-hidden="true">
                ✓
              </div>
              <h3>Verified first</h3>
              <p>Market facts carry their source. Interpretation is labeled as interpretation.</p>
              <span className="principle-arrow">
                <Arrow />
              </span>
            </article>
            <article className="principle-card">
              <span className="principle-index">02</span>
              <div className="principle-symbol risk-symbol" aria-hidden="true">
                ⌁
              </div>
              <h3>Risk, explained</h3>
              <p>A transparent score shows the factors behind the number.</p>
              <span className="principle-arrow">
                <Arrow />
              </span>
            </article>
            <article className="principle-card">
              <span className="principle-index">03</span>
              <div className="principle-symbol action-symbol" aria-hidden="true">
                ↗
              </div>
              <h3>Action with limits</h3>
              <p>
                Research comes first. Any future live trading requires a separate security gate.
              </p>
              <span className="principle-arrow">
                <Arrow />
              </span>
            </article>
          </section>
          <footer className="workspace-footer">
            <span>
              TERPS <span className="footer-separator">/</span> BUILT FOR BETTER QUESTIONS
            </span>
            <span className="footer-disclaimer">
              Risk controls are informational and are not financial advice.
            </span>
          </footer>
        </main>
      </div>
      <nav className="mobile-navigation" aria-label="Mobile navigation">
        <a className="mobile-nav-active" href="#workspace" aria-current="page">
          <span>⌂</span>Terminal
        </a>
        <a href="#system-intelligence">
          <span>⌕</span>How it works
        </a>
        <a href="#protocol-status">
          <span>◇</span>Protocol
        </a>
      </nav>
    </div>
  );
}
