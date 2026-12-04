import { afterEach, describe, expect, it } from "vitest";
import { createWorkerServer } from "./server.js";

describe("worker health endpoint", () => {
  const server = createWorkerServer();

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  it("returns liveness and not-found responses", async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected an ephemeral TCP port");

    const healthResponse = await fetch(`http://127.0.0.1:${address.port}/health`);
    expect(healthResponse.status).toBe(200);
    await expect(healthResponse.json()).resolves.toMatchObject({ service: "worker", status: "ok" });

    const notFoundResponse = await fetch(`http://127.0.0.1:${address.port}/unknown`);
    expect(notFoundResponse.status).toBe(404);
  });
});
