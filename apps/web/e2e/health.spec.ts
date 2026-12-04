import { expect, test } from "@playwright/test";

test("web health endpoint is reachable in a browser test run", async ({ request }) => {
  const response = await request.get("/api/health");

  expect(response.ok()).toBeTruthy();
  await expect(response.json()).resolves.toMatchObject({ service: "web", status: "ok" });
});
