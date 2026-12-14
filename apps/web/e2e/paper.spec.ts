import { expect, test } from "@playwright/test";

test("paper route requires authentication and rejects foreign origins", async ({
  request,
  baseURL,
}) => {
  for (const [origin, status] of [
    [baseURL, 401],
    ["https://invalid.example", 403],
  ] as const) {
    const result = await request.post("/api/v1/paper", {
      headers: { origin: origin ?? "" },
      data: { action: "refresh" },
    });
    expect(result.status()).toBe(status);
  }
});
test("phone preview requires confirmation and reflects a blocked market", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route("**/api/v1/auth/session", (route) =>
    route.fulfill({
      json: {
        authenticated: true,
        localAuthAvailable: false,
        session: {
          user: {
            id: "paper",
            firstName: "Paper",
            lastName: null,
            username: null,
            provider: "telegram",
          },
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      },
    }),
  );
  let opens = 0;
  await page.route("**/api/v1/paper", (route) => {
    const order = route.request().postDataJSON();
    if (order.action === "open") {
      opens++;
      expect(order.side).toBe("short");
      expect(order.leverage).toBe(2);
    }
    return route.fulfill({
      json: {
        positions: [],
        history: [],
        cash: "10000000000",
        realized: "0",
        quote: {
          at: Date.now(),
          price: "100000000",
          limit: opens ? 0 : 2,
          band: opens ? "critical" : "high",
          score: opens ? 80 : 58,
          coverage: 36,
          version: "1",
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Open SOL-PERP sandbox" }).click();
  await page.getByRole("button", { name: "SHORT", exact: true }).click();
  await page.getByLabel("Leverage").selectOption("2");
  await page.getByText("Preview position").click();
  await expect(page.getByText(/Exposure 100.00/)).toBeVisible();
  expect(opens).toBe(0);
  await expect
    .poll(async () => {
      const confirm = await page.getByText("Confirm paper order").boundingBox();
      const nav = await page.locator(".mobile-navigation").boundingBox();
      return !!confirm && !!nav && confirm.y + confirm.height < nav.y && confirm.y > 60;
    })
    .toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByText("Confirm paper order").click();
  await expect(page.getByText("Preview position")).toBeDisabled();
  expect(opens).toBe(1);
});
