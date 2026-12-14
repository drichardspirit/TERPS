export const mint = "So11111111111111111111111111111111111111112";
export const policy = {
  initial: 10000_000000n,
  feeBps: 5n,
  maintenanceBps: 50n,
  fundingBps: 1n,
  age: 120000,
};
export type Side = "long" | "short";
export type Sizing = {
  id: string;
  side: Side;
  margin: string;
  leverage: number;
  entry: string;
  opened: number;
};
export function openingTerms(margin: bigint, leverage: number) {
  return {
    model: 1,
    feeBps: Number(policy.feeBps),
    fundingBps: Number(policy.fundingBps),
    maintenanceBps: Number(policy.maintenanceBps),
    fundingMs: 28800000,
    entryFee: String(ceil(margin * BigInt(leverage) * policy.feeBps, 10000n)),
  };
}
export type Position = Sizing & ReturnType<typeof openingTerms>;
export type Order =
  | { action: "open"; id: string; side: Side; margin: string; leverage: number; limit: string }
  | { action: "close"; id: string }
  | { action: "refresh" };
export class Refusal extends Error {}
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Refusal(message);
}
export function units(value: string) {
  ensure(/^\d{1,9}(\.\d{1,6})?$/.test(value), "Use up to six decimals.");
  const [a, b = ""] = value.split(".");
  return BigInt((a ?? "0") + b.padEnd(6, "0"));
}
export function usd(value: bigint | string) {
  const n = BigInt(value);
  return (
    (n < 0n ? "−" : "") +
    (n < 0n ? -n : n) / 1000000n +
    "." +
    ((n < 0n ? -n : n) % 1000000n)
      .toString()
      .padStart(6, "0")
      .replace(/0{1,4}$/, "")
      .padEnd(2, "0")
  );
}
export function cap(band: string) {
  return band === "low" ? 10 : band === "moderate" ? 5 : band === "high" ? 2 : 0;
}
export function fresh(at: number, now: number) {
  return Number.isSafeInteger(at) && at <= now && now - at <= policy.age;
}
function ceil(n: bigint, d: bigint) {
  return (n + d - 1n) / d;
}
export function markPosition(p: Position, price: bigint, now: number) {
  ensure(p.model === 1, "Unsupported accounting version");
  const margin = BigInt(p.margin),
    entry = BigInt(p.entry),
    n = margin * BigInt(p.leverage);
  const sign = p.side === "long" ? 1n : -1n;
  const pnl = (sign * n * (price - entry)) / entry;
  const entryFee = BigInt(p.entryFee);
  const exitFee = ceil(n * price * BigInt(p.feeBps), entry * 10000n);
  const funding = ceil(
    n * BigInt(p.fundingBps) * BigInt(Math.max(0, now - p.opened)),
    10000n * BigInt(p.fundingMs),
  );
  const maintenance = ceil(n * BigInt(p.maintenanceBps), 10000n);
  const equity = margin + pnl - funding - exitFee;
  const payout = equity > 0n ? equity : 0n;
  const threshold =
    (entry * (n - sign * (margin - funding - maintenance)) * 10000n) /
    (n * (10000n - sign * BigInt(p.feeBps)));
  return {
    notional: String(n),
    entryFee: String(entryFee),
    exitFee: String(exitFee),
    funding: String(funding),
    maintenance: String(maintenance),
    liquidation: String(threshold),
    gross: String(pnl),
    net: String(payout - margin - entryFee),
    payout: String(payout),
    liquidated: equity <= maintenance,
    quantity: String((n * 1000000000n) / entry),
  };
}
export type PaperView = {
  cash: string;
  realized: string;
  positions: (Position & { mark: ReturnType<typeof markPosition> | null })[];
  history: { kind: string; amount: string; at: string; details: Record<string, string> }[];
  quote: {
    price: string;
    at: number;
    score: number | null;
    band: string;
    limit: number;
    coverage: number;
    version: string;
  } | null;
};
