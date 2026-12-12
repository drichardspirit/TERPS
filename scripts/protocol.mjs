import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const targets = new Set([
  "fmt",
  "lint",
  "unit-test",
  "build",
  "validator-health",
  "validator-test",
  "validate",
]);
const target = process.argv[2];

if (!target || !targets.has(target)) {
  console.error(`Usage: node scripts/protocol.mjs <${[...targets].join("|")}>`);
  process.exit(2);
}

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const protocolRoot = path.join(repositoryRoot, "protocol");

function toWslPath(windowsPath) {
  const parsed = path.win32.parse(windowsPath);
  const drive = parsed.root.slice(0, 2);
  if (!/^[A-Za-z]:$/.test(drive)) {
    throw new Error(`The WSL bridge requires a drive-letter workspace path: ${windowsPath}`);
  }

  const remainder = windowsPath.slice(parsed.root.length).split(path.win32.sep).join("/");
  return `/mnt/${drive[0].toLowerCase()}/${remainder}`;
}

function quoteForBash(value) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

const result =
  process.platform === "win32"
    ? spawnSync(
        "wsl.exe",
        [
          "-d",
          "Ubuntu",
          "--",
          "/bin/bash",
          "-lc",
          `cd -- ${quoteForBash(toWslPath(protocolRoot))} && exec make ${quoteForBash(target)}`,
        ],
        { stdio: "inherit" },
      )
    : spawnSync("make", ["-C", protocolRoot, target], { stdio: "inherit" });

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
