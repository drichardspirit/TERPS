import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const demoAddress = "DEMO-MINT-EMBER-001";

test("a guest can open the public synthetic demo without live market requests", async ({
  page,
}) => {
  let liveResearchRequested = false;
  await page.setViewportSize({ width: 390, height: 844 });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/tokens/research") {
      liveResearchRequested = true;
    }
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Explore sample report" }).click();
  await page.getByRole("button", { name: "Load illustrative Ember research case" }).click();

  await expect(page.getByRole("heading", { name: "Ember EMBER" })).toBeVisible();
  await expect(page.getByText("SAMPLE REPORT · SYNTHETIC DATA")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Risk assessment" })).toBeVisible();
  await page.getByText("View risk factors").click();
  await expect(page.locator(".risk-factor-grid")).toBeVisible();
  await expect(page.locator(".pool-chart")).toBeVisible();
  expect(liveResearchRequested).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("local demo can research a clearly labeled synthetic market fixture", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/v1/auth/session", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: true,
        session: {
          user: {
            id: "local-demo",
            firstName: "Demo Trader",
            lastName: null,
            username: "demo",
            provider: "local-demo",
          },
          expiresAt: "2026-12-11T12:00:00.000Z",
        },
        localAuthAvailable: true,
      }),
    });
  });
  await page.route("**/api/v1/demo/research**", async (route) => {
    const requestBody = {
      query: new URL(route.request().url()).searchParams.get("query"),
    };
    if (requestBody.query === "EMBER") {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          kind: "search",
          query: "EMBER",
          source: "demo-fixture",
          results: [
            {
              address: demoAddress,
              name: "Ember",
              symbol: "EMBER",
              imageUrl: null,
              poolAddress: "DEMO-POOL-EMBER-USDC-001",
              poolName: "EMBER / USDC",
              dexName: "Illustrative AMM",
              priceUsd: 0.0042,
              liquidityUsd: 68000,
            },
          ],
        }),
      });
      return;
    }

    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        kind: "token",
        token: {
          source: "demo-fixture",
          retrievedAt: "2026-12-05T12:00:00.000Z",
          network: "solana",
          token: {
            address: demoAddress,
            name: "Ember",
            symbol: "EMBER",
            imageUrl: null,
            decimals: 6,
            coingeckoId: null,
          },
          market: {
            priceUsd: 0.0042,
            marketCapUsd: 2604000,
            fdvUsd: 4200000,
            volume24hUsd: 147000,
            liquidityUsd: 68000,
            priceChange24hPct: 18.4,
          },
          pools: [
            {
              address: "DEMO-POOL-EMBER-USDC-001",
              name: "EMBER / USDC",
              dexName: "Illustrative AMM",
              liquidityUsd: 68000,
              volume24hUsd: 147000,
              priceChange24hPct: 18.4,
              createdAt: "2026-12-03T12:00:00.000Z",
            },
          ],
        },
        risk: {
          algorithmId: "longtail-deterministic-risk",
          algorithmVersion: "1.0.0",
          evaluatedAt: "2026-12-05T12:00:00.000Z",
          score: 63,
          band: "high",
          coveragePercent: 36,
          uncertaintyPenaltyPoints: 13,
          illustrativeEvidence: true,
          factors: [
            {
              key: "liquidity",
              label: "Liquidity",
              weight: 20,
              status: "scored",
              score: 40,
              coveredWeight: 20,
              explanation: "The factor score is the weighted mean of its scored metrics.",
            },
            {
              key: "holderConcentration",
              label: "Holder concentration",
              weight: 15,
              status: "unavailable",
              score: null,
              coveredWeight: 0,
              explanation: "No fresh, reliable evidence was available for this factor.",
            },
            {
              key: "tokenAuthorities",
              label: "Token authorities",
              weight: 15,
              status: "unavailable",
              score: null,
              coveredWeight: 0,
              explanation: "No fresh, reliable evidence was available for this factor.",
            },
            {
              key: "poolStability",
              label: "Pool stability",
              weight: 15,
              status: "partial",
              score: 80,
              coveredWeight: 6,
              explanation:
                "Some factor evidence is unavailable, stale, or unreliable; the displayed factor score uses only scored metrics.",
            },
            {
              key: "volatility",
              label: "Volatility",
              weight: 10,
              status: "unavailable",
              score: null,
              coveredWeight: 0,
              explanation: "No fresh, reliable evidence was available for this factor.",
            },
            {
              key: "volumeQuality",
              label: "Volume quality",
              weight: 10,
              status: "scored",
              score: 55,
              coveredWeight: 10,
              explanation: "The factor score is the weighted mean of its scored metrics.",
            },
            {
              key: "tokenAge",
              label: "Token age",
              weight: 5,
              status: "unavailable",
              score: null,
              coveredWeight: 0,
              explanation: "No fresh, reliable evidence was available for this factor.",
            },
            {
              key: "activity",
              label: "Trading activity",
              weight: 10,
              status: "unavailable",
              score: null,
              coveredWeight: 0,
              explanation: "No fresh, reliable evidence was available for this factor.",
            },
          ],
          metrics: [
            {
              key: "liquidityUsd",
              label: "Token-side reserves",
              weight: 20,
              status: "scored",
              value: 68000,
              unit: "USD",
              score: 40,
              provenance: {
                source: "demo-fixture",
                field: "market.liquidityUsd",
                observedAt: "2026-12-05T12:00:00.000Z",
                quality: "illustrative",
              },
              reason: "$50,000 to under $100,000 maps to 40/100 risk.",
            },
            {
              key: "top10HolderConcentrationPct",
              label: "Top 10 holder share",
              weight: 15,
              status: "missing",
              value: null,
              unit: "%",
              score: null,
              provenance: null,
              reason: "Top-holder concentration is not in the current market-data contract.",
            },
            {
              key: "mintAuthorityActive",
              label: "Mint authority active",
              weight: 8,
              status: "missing",
              value: null,
              unit: "boolean",
              score: null,
              provenance: null,
              reason: "Mint authority status is not in the current market-data contract.",
            },
            {
              key: "freezeAuthorityActive",
              label: "Freeze authority active",
              weight: 7,
              status: "missing",
              value: null,
              unit: "boolean",
              score: null,
              provenance: null,
              reason: "Freeze authority status is not in the current market-data contract.",
            },
            {
              key: "poolAgeHours",
              label: "First returned pool age",
              weight: 6,
              status: "scored",
              value: 48,
              unit: "hours",
              score: 80,
              provenance: {
                source: "demo-fixture",
                field: "pools[0].createdAt",
                observedAt: "2026-12-05T12:00:00.000Z",
                quality: "illustrative",
              },
              reason: "24 to under 168 hours maps to 80/100 risk.",
            },
            {
              key: "liquidityChange24hPct",
              label: "24h liquidity change",
              weight: 9,
              status: "missing",
              value: null,
              unit: "%",
              score: null,
              provenance: null,
              reason: "A 24h reserve change is not in the current market-data contract.",
            },
            {
              key: "realizedVolatility24hPct",
              label: "24h realized volatility",
              weight: 10,
              status: "missing",
              value: null,
              unit: "%",
              score: null,
              provenance: null,
              reason:
                "Realized volatility is not in the current market-data contract; price change is not a substitute.",
            },
            {
              key: "volumeTurnoverRatio24h",
              label: "24h volume / token-side reserves",
              weight: 10,
              status: "scored",
              value: 147000 / 68000,
              unit: "ratio",
              score: 55,
              provenance: {
                source: "demo-fixture",
                field: "market.volume24hUsd / market.liquidityUsd",
                observedAt: "2026-12-05T12:00:00.000Z",
                quality: "illustrative",
              },
              reason: "2 to under 5 turnover maps to 55/100 risk.",
            },
            {
              key: "tokenAgeDays",
              label: "Token age",
              weight: 5,
              status: "missing",
              value: null,
              unit: "days",
              score: null,
              provenance: null,
              reason:
                "Token creation age is not in the current market-data contract; pool age is not a substitute.",
            },
            {
              key: "transactions24h",
              label: "24h swap count",
              weight: 10,
              status: "missing",
              value: null,
              unit: "transactions",
              score: null,
              provenance: null,
              reason: "Transaction counts are not in the current market-data contract.",
            },
          ],
          disclaimer: "Deterministic risk heuristic based on cited evidence; not financial advice.",
        },
      }),
    });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Research a Solana token" })).toBeVisible();
  await expect(page.getByText("Sample markets")).toBeVisible();
  await expect(
    page.getByText("Choose a synthetic market to explore its risk profile."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Load illustrative Ember research case" }).click();
  await expect(page.getByRole("heading", { name: "Ember EMBER" })).toBeVisible();
  await expect(page.getByText("SAMPLE REPORT · SYNTHETIC DATA")).toBeVisible();
  await expect(page.getByRole("link", { name: "Powered by CoinGecko API" })).toHaveCount(0);
  await expect(page.getByText("Synthetic ID · not a Solana mint")).toBeVisible();
  await expect(page.getByText("Source: TERPS sample dataset · No live prices.")).toBeVisible();
  await expect(page.locator(".snapshot-metrics")).toContainText("Market cap");
  await expect(page.locator(".snapshot-metrics")).toContainText("$2.6M");
  await expect(page.getByRole("heading", { name: "Risk assessment" })).toBeVisible();
  await expect(page.locator(".risk-score")).toContainText("63");
  await expect(page.getByText("Sample score based on synthetic market data.")).toBeVisible();
  await page.getByText("Evidence, thresholds, and provenance").click();
  await expect(page.locator(".risk-evidence-list")).toContainText(
    "price change is not a substitute",
  );
  await page.getByText("Evidence, thresholds, and provenance").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  if (process.env.TERPS_CAPTURE_DEMO_SCREENSHOTS === "true") {
    const screenshotDirectory = path.join(process.cwd(), "docs", "screenshots");
    await mkdir(screenshotDirectory, { recursive: true });
    await page.setViewportSize({ width: 390, height: 960 });
    await page.locator(".token-snapshot").evaluate((element) => {
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 76);
    });
    await page.screenshot({
      path: path.join(screenshotDirectory, "terps-research-mobile-ember.png"),
      fullPage: false,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.locator(".token-snapshot").evaluate((element) => {
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 76);
    });
    await page.screenshot({
      path: path.join(screenshotDirectory, "terps-research-desktop-ember.png"),
      fullPage: false,
      animations: "disabled",
    });
  }
});

test("attributes provider-labeled market search results to CoinGecko", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/v1/auth/session", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: true,
        session: {
          user: {
            id: "local-demo",
            firstName: "Demo Trader",
            lastName: null,
            username: "demo",
            provider: "telegram",
          },
          expiresAt: "2026-12-11T12:00:00.000Z",
        },
        localAuthAvailable: true,
      }),
    });
  });
  await page.route("**/api/v1/tokens/research", async (route) => {
    const requestBody = route.request().postDataJSON() as { query: string };
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        kind: "search",
        query: requestBody.query,
        source: "coingecko",
        results: [
          {
            address: "So11111111111111111111111111111111111111112",
            name: "Wrapped SOL",
            symbol: "SOL",
            imageUrl: null,
            poolAddress: "test-pool-address",
            poolName: "SOL / USDC",
            dexName: "Test DEX",
            priceUsd: 100,
            liquidityUsd: 1_000_000,
          },
        ],
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("Solana token address, name, or ticker").fill("SOL");
  await page.getByRole("button", { name: "Research token" }).click();
  const attribution = page.getByRole("link", { name: "Powered by CoinGecko API" });
  await expect(attribution).toBeVisible();
  await expect(attribution).toHaveAttribute("href", "https://www.coingecko.com/en/api");
});

test("a Telegram research deep link loads the requested token after session verification", async ({
  page,
}) => {
  const mintAddress = "So11111111111111111111111111111111111111112";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/v1/auth/session", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: true,
        session: {
          user: {
            id: "local-demo",
            firstName: "Demo Trader",
            lastName: null,
            username: "demo",
            provider: "telegram",
          },
          expiresAt: "2026-12-11T12:00:00.000Z",
        },
        localAuthAvailable: true,
      }),
    });
  });
  await page.route("**/api/v1/tokens/research", async (route) => {
    const requestBody = route.request().postDataJSON() as { query: string };
    expect(requestBody.query).toBe(mintAddress);
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        kind: "search",
        query: mintAddress,
        source: "demo-fixture",
        results: [
          {
            address: "So11111111111111111111111111111111111111112",
            name: "Bonk",
            symbol: "BONK",
            imageUrl: null,
            poolAddress: "pool-address",
            poolName: "BONK / SOL",
            dexName: "Illustrative AMM",
            priceUsd: 0.0001,
            liquidityUsd: 1_000_000,
          },
        ],
      }),
    });
  });

  await page.goto(`/?research=${mintAddress}`);
  await expect(page.getByRole("heading", { name: "Research a Solana token" })).toBeVisible();
  await expect(page.getByLabel("Solana token address, name, or ticker")).toHaveValue(mintAddress);
  await expect(page.getByText("1 matching pool")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("hourly report chart switches ranges and supports keyboard inspection", async ({
  page,
  request,
}) => {
  const sample = await request.get("/api/v1/demo/research?query=" + demoAddress);
  const snapshot = await sample.json();
  snapshot.token.source = "coingecko";
  const end = Math.floor(Date.now() / 3600000) * 3600;
  await page.route("**/api/v1/auth/session", (route) =>
    route.fulfill({
      json: {
        authenticated: true,
        localAuthAvailable: false,
        session: {
          user: {
            id: "test",
            firstName: "Trader",
            lastName: null,
            username: null,
            provider: "telegram",
          },
          expiresAt: "2030-12-31T00:00:00Z",
        },
      },
    }),
  );
  await page.route("**/api/v1/tokens/research", (route) => route.fulfill({ json: snapshot }));
  await page.route("**/api/v1/tokens/research?view=hourly", (route) =>
    route.fulfill({
      json: [
        { time: end - 90000, price: 1 },
        { time: end - 3600, price: 2 },
        { time: end, price: 3 },
      ],
    }),
  );
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto("/");
  await page.locator("#token-query").fill("SOL");
  await page.getByRole("button", { name: "Research token" }).click();
  await expect(page.locator(".chart-range")).toContainText("Low $2");
  await page.getByRole("button", { name: "7D" }).click();
  await expect(page.locator(".chart-range")).toContainText("Low $1");
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.locator(".price-chart output")).toContainText("$2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
