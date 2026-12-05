# TERPS responsive design system

**Status:** M4 applies the TERPS brand and evidence-first research dashboard. The responsive trading-terminal guidance below remains the target for future wallet and trading work in M7.

## Brand and visual language

- Product wordmark: **TERPS**. Use uppercase in the terminal wordmark and normal title case in prose.
- Tone: disciplined, clear, evidence-led trading terminal. Favor small data labels, explicit states and legible values over decorative crypto motifs.
- Base the first implementation pass on the existing charcoal UI: canvas near `#0c0f10`, subtle borders near `#252c2d`, primary text near `#e6e9e6`, secondary text near `#98a2a0`, and restrained sage accent near `#a1bd96`. Recheck contrast after applying semantic colors.
- Use semantic green/red only for positive/negative direction, amber for warnings and liquidation proximity, and neutral gray for missing/stale data. Never encode risk state by color alone; pair every state with text and/or an icon.
- Use the existing UI font stack and tabular numerals for prices, PnL, margin, funding, leverage, and timestamps. Numeric columns should align and preserve signs/units.
- Keep surfaces flat with subtle borders and moderate radii (about 4–8 px). Avoid large rounded cards, strong gradients, flashing motion, generic AI robot art, or decorative candlesticks that imply live data when a feed is unavailable.

## Layouts

### Telegram Mini App and narrow mobile (320–759 px)

- Respect Telegram safe-area insets, browser viewport changes, and bottom navigation. Test at 320, 360, 390, and 430 px widths.
- Use a compact top bar with TERPS identity, network/test-collateral indicator, and wallet state. Put core navigation in a fixed bottom bar above the safe area.
- Stack market summary, chart, position state, and risk information. Keep the most important price, position side/size, isolated collateral, unrealized PnL, and liquidation proximity visible without horizontal scrolling.
- Open the order ticket as an accessible bottom sheet or full-height panel. Keep Long/Short, size, leverage, margin, fee, funding, max exposure, and liquidation estimate together in the review before wallet signing.
- Use touch targets at least 44×44 CSS px. Avoid hover-only tooltips; details should open with tap and keyboard. Make tables horizontally scroll only when columns cannot be responsibly collapsed.

### Tablet (760–1,039 px)

- Use a compact collapsible navigation rail and a two-column research/trading workspace where content width allows.
- Keep order entry adjacent to chart/market state; move extended position history and provider provenance into tabs or disclosure sections.

### Desktop (1,040 px and wider)

- Use a stable navigation rail, top-level network/wallet status, and a content grid with chart/market data beside a persistent order ticket.
- Show open positions and account events below the primary workspace. Keep research provenance, risk factor detail, and protocol status available without covering the chart.
- Avoid stretching dense metric cards across ultrawide displays; constrain line length and maintain consistent column alignment.

## Trading states and safety copy

- Persistently label **DEVNET**, **TEST COLLATERAL — NO REAL VALUE**, and the connected wallet/network. Hide or disable controls that target a different cluster.
- Distinguish wallet-connected from authenticated Telegram identity; neither status implies the other.
- Before signing, show market, side, position size, isolated collateral, leverage, initial and maintenance margin, price guard, estimated entry, fees, funding convention/rate timestamp, liquidation estimate, max leverage and max notional. Explain which estimates depend on live oracle or execution data.
- Show oracle source status, last publish time, confidence/quality status, keeper/funding health and market paused/reduce-only status. Make missing, stale, simulated, or illustrative data explicit.
- Provide clear transaction states: draft, wallet approval requested, submitted, confirmed, failed, expired, and reconciliation needed. Never show success based only on an API response or wallet popup.
- Warnings and controls must be accessible by text, not just colors. Use non-blocking explanation for routine risk and a deliberate confirmation for high-impact actions such as opening high-leverage or liquidatable positions.

## Accessibility and motion

- Target WCAG 2.2 AA text contrast; verify semantic risk colors against dark surfaces.
- Support keyboard navigation, visible focus, screen-reader labels for charts/price changes and status regions, reduced motion, 200% zoom, and dynamic type.
- Do not make animated price changes the only update signal. Respect reduced-motion settings and avoid flashing urgency effects.
- Keep transaction confirmation copy short, literal, and screen-reader friendly; announce state changes through accessible live regions without repeatedly interrupting.

## Responsive acceptance checks for M4/M7

- No horizontal page overflow at supported mobile widths; Telegram safe areas do not cover actions.
- A new user can inspect token research/risk in M4 and review/sign a devnet-only SOL-PERP transaction in M7 without leaving Telegram, while desktop browsers retain the same functions.
- Every financial value shows unit, sign, source/time or an explicit unavailable state. Simulator/demo values are visibly labeled and never share live-data styling without a label.
- Wallet disconnect, wrong cluster, stale oracle, paused market, failed transaction, expired blockhash, low collateral, leverage-limit rejection, and liquidation warning all have designed and tested states.
