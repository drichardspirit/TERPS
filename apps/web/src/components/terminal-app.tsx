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
      <div className="nav-link nav-link-muted" aria-disabled="true">
        <span className="nav-glyph">◷</span>Watchlist<span className="nav-soon">SOON</span>
      </div>
      <div className="nav-link nav-link-muted" aria-disabled="true">
        <span className="nav-glyph">↗</span>Positions<span className="nav-soon">SOON</span>
      </div>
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

  const displayName = session?.user.firstName ?? "Guest";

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
            <div
              className="wallet-status"
              title="Wallet connection is optional. Paper trading will not require one."
            >
              <span className="wallet-status-dot" />
              Wallet optional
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
                TERPS brings source-aware token research and deterministic risk into your Telegram
                workspace. Every result keeps verified market data separate from interpretation.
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
                    {session ? `Welcome, ${displayName}` : "Your research desk, in Telegram"}
                  </h2>
                  <p>
                    {session
                      ? session.user.provider === "local-demo"
                        ? "You are in clearly labeled local demo mode. No wallet is connected or required."
                        : "Your Telegram identity is verified. Your private workspace is ready."
                      : isTelegram
                        ? "Your Telegram session will be verified securely before TERPS opens your workspace."
                        : "Open TERPS in Telegram to verify your identity and continue to your workspace."}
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
                ) : localAuthAvailable ? (
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={() => void handleDemoLogin()}
                    disabled={loading || working}
                  >
                    {working ? "Opening demo…" : "Enter demo mode"}
                    <Arrow />
                  </button>
                ) : (
                  <span className="telegram-status">
                    <span className="status-dot" />
                    {loading
                      ? "Checking session"
                      : isTelegram
                        ? "Verifying Telegram"
                        : "Telegram only"}
                  </span>
                )}
                {!session && !localAuthAvailable && (
                  <span className="access-hint">
                    {isTelegram
                      ? "Verification runs on TERPS servers."
                      : "Local demo is available only when explicitly enabled in development."}
                  </span>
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

          {session && (
            <MarketResearchPanel
              demoMode={session.user.provider === "local-demo"}
              {...(initialResearchQuery ? { initialQuery: initialResearchQuery } : {})}
            />
          )}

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
        <span aria-disabled="true">
          <span>◷</span>Watchlist
        </span>
        <span aria-disabled="true">
          <span>↗</span>Positions
        </span>
      </nav>
    </div>
  );
}
