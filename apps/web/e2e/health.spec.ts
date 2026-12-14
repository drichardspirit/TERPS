import { expect, test } from "@playwright/test";

test("web health endpoint is reachable in a browser test run", async ({ request }) => {
  const response = await request.get("/api/health");

  expect(response.ok()).toBeTruthy();
  await expect(response.json()).resolves.toMatchObject({ service: "web", status: "ok" });
});

test("unauthenticated users are denied by protected auth endpoints", async ({ request }) => {
  const response = await request.get("/api/v1/auth/me");
  expect(response.status()).toBe(401);
  await expect(response.json()).resolves.toMatchObject({ error: "Authentication required" });

  const session = await request.get("/api/v1/auth/session");
  expect(session.ok()).toBeTruthy();
  await expect(session.json()).resolves.toMatchObject({
    authenticated: false,
    localAuthAvailable: false,
  });

  const localLogin = await request.post("/api/v1/auth/local");
  expect(localLogin.status()).toBe(404);

  const oversizedLogin = await request.post("/api/v1/auth/telegram", {
    headers: { "content-type": "application/json" },
    data: { initData: "x".repeat(9_100) },
  });
  expect(oversizedLogin.status()).toBe(413);

  const invalidCookie = await request.get("/api/v1/auth/me", {
    headers: { cookie: "longtail_session=forged-token" },
  });
  expect(invalidCookie.status()).toBe(401);

  const logout = await request.post("/api/v1/auth/logout");
  expect(logout.ok()).toBeTruthy();
});

test("desktop terminal renders its accessible workspace shell", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Read the signal. Respect the risk." }),
  ).toBeVisible();
  await expect(page).toHaveTitle("TERPS — Solana Research Terminal");
  await expect(page.locator(".brand-lockup").first()).toContainText("TERPS");
  await expect(page.getByText("No wallet required for research")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeHidden();
  await expect(page).toHaveScreenshot("terminal-desktop.png", {
    fullPage: true,
    animations: "disabled",
  });
});

test("mobile terminal respects the viewport and shows bottom navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Read the signal. Respect the risk." }),
  ).toBeVisible();
  await expect(page).toHaveTitle("TERPS — Solana Research Terminal");
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(
    await page.locator("html").evaluate((element) => getComputedStyle(element).colorScheme),
  ).toBe("light");
  await expect(page).toHaveScreenshot("terminal-mobile.png", {
    animations: "disabled",
  });
});
