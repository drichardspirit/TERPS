import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import path from "node:path";
import type { FullConfig } from "@playwright/test";

const port = 31_000;
const healthUrl = `http://127.0.0.1:${port}/api/health`;

export default async function globalSetup(_config: FullConfig): Promise<() => Promise<void>> {
  const workspaceRoot = process.cwd();
  const webDirectory = path.join(workspaceRoot, "apps", "web");
  const buildId = path.join(webDirectory, ".next", "BUILD_ID");
  if (!existsSync(buildId)) {
    throw new Error("Missing Next.js production build. Run `pnpm build` before `pnpm test:e2e`.");
  }
  const nextCli = path.join(webDirectory, "node_modules", "next", "dist", "bin", "next");
  const serverEnvironment = {
    ...process.env,
    PORT: String(port),
    LOCAL_AUTH_ENABLED: "false",
    DATABASE_URL: "postgresql://longtail:longtail@127.0.0.1:1/longtail",
    TELEGRAM_BOT_TOKEN: "e2e-placeholder-token",
  };
  const server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1"], {
    cwd: webDirectory,
    env: serverEnvironment,
    stdio: "ignore",
  });

  let serverExit: string | undefined;
  server.once("exit", (code, signal) => {
    serverExit = `code=${String(code)}, signal=${String(signal)}`;
  });

  async function stopServer(): Promise<void> {
    if (server.exitCode !== null || server.signalCode !== null) return;

    const exited = once(server, "exit").then(() => undefined);
    server.kill();
    const forceKillTimer = setTimeout(() => server.kill("SIGKILL"), 5_000);
    await exited;
    clearTimeout(forceKillTimer);
  }

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (serverExit) {
      throw new Error(`Next.js production server exited before becoming ready (${serverExit})`);
    }

    try {
      const response = await fetch(healthUrl);
      if (response.ok) return async () => stopServer();
    } catch {
      // The listener may not have bound yet; retry until the startup deadline.
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  await stopServer();
  throw new Error("Next.js production server did not become ready within 60 seconds");
}
