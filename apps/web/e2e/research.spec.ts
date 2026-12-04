import { expect, test } from "@playwright/test";

const demoAddress = "4wBqpZM9xaSheZzJSMawUKKwhdpChKbZ5eu5ky4Vigw";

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
  await page.route("**/api/v1/tokens/research", async (route) => {
    const requestBody = route.request().postDataJSON() as { query: string };
    if (requestBody.query === "TAIL") {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          kind: "search",
          query: "TAIL",
          source: "demo-fixture",
          results: [
            {
              address: demoAddress,
              name: "Tailwind Demo",
              symbol: "TAIL",
              imageUrl: null,
              poolAddress: "DemoPoolMeteoraUsdc001",
              poolName: "TAIL / USDC",
              dexName: "Meteora",
              priceUsd: 0.00184,
              liquidityUsd: 28400,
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
          retrievedAt: "2026-12-04T12:00:00.000Z",
          network: "solana",
          token: {
            address: demoAddress,
            name: "Tailwind Demo",
            symbol: "TAIL",
            imageUrl: null,
            decimals: 6,
            coingeckoId: null,
          },
          market: {
            priceUsd: 0.00184,
            marketCapUsd: null,
            fdvUsd: 1840000,
            volume24hUsd: 214600,
            liquidityUsd: 28400,
            priceChange24hPct: -12.6,
          },
          pools: [
            {
              address: "DemoPoolMeteoraUsdc001",
              name: "TAIL / USDC",
              dexName: "Meteora",
              liquidityUsd: 28400,
              volume24hUsd: 214600,
              priceChange24hPct: -12.6,
              createdAt: "2026-10-21T14:30:00.000Z",
            },
          ],
        },
      }),
    });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Research a Solana token" })).toBeVisible();
  await page.getByRole("button", { name: "Load demo fixture" }).click();
  await expect(page.getByRole("heading", { name: "Tailwind Demo TAIL" })).toBeVisible();
  await expect(page.getByText("DEMO FIXTURE · ILLUSTRATIVE DATA")).toBeVisible();
  await expect(
    page.getByText("Synthetic demo values only. No live market request was made."),
  ).toBeVisible();
  await expect(page.locator(".snapshot-metrics")).toContainText("Market cap");
  await expect(page.locator(".snapshot-metrics")).toContainText("—");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
