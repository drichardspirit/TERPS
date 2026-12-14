import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { classifyRiskBand } from "@terps/risk-engine";
import { expect, it } from "vitest";
import { cap, fresh, markPosition, openingTerms, policy, units, usd } from "./paper";
import { transact } from "./paper-store";

it("sizes both directions and accounts for carry and liquidation", () => {
  const p = {
    id: "test",
    ...openingTerms(100000000n, 2),
    margin: "100000000",
    entry: "100000000",
    opened: 0,
    leverage: 2,
    side: "long" as const,
  };
  expect(markPosition(p, units("110"), 28800000)).toMatchObject({
    gross: "20000000",
    entryFee: "100000",
    exitFee: "110000",
    funding: "20000",
    net: "19770000",
    maintenance: "1000000",
    quantity: "2000000000",
  });
  expect(markPosition({ ...p, side: "short" }, units("110"), 0).gross).toBe("-20000000");
  for (const side of ["long", "short"] as const) {
    const threshold = BigInt(markPosition({ ...p, side }, units("100"), 0).liquidation);
    const step = side === "long" ? 10n : -10n;
    expect(markPosition({ ...p, side }, threshold - step, 0).liquidated).toBe(true);
    expect(markPosition({ ...p, side }, threshold + step, 0).liquidated).toBe(false);
  }
  expect(usd(units("1.000001"))).toBe("1.000001");
  expect(() => units("-1")).toThrow();
  expect([0, 24, 25, 49, 50, 74, 75, 100].map((n) => cap(classifyRiskBand(n)))).toEqual([
    10, 10, 5, 5, 2, 2, 0, 0,
  ]);
  expect(fresh(1, policy.age + 2)).toBe(false);
});
it("keeps stored terms when defaults change and rejects unknown models", () => {
  const p = {
    id: "old",
    side: "long" as const,
    opened: 0,
    margin: "100000000",
    entry: "100000000",
    leverage: 2,
    model: 1,
    entryFee: "200000",
    feeBps: 10,
    fundingBps: 3,
    fundingMs: 3600000,
    maintenanceBps: 100,
  };
  expect(markPosition(p, units("110"), 3600000)).toMatchObject({
    entryFee: "200000",
    exitFee: "220000",
    funding: "60000",
    maintenance: "2000000",
    net: "19520000",
  });
  expect(() => markPosition({ ...p, model: 2 }, units("110"), 0)).toThrow(/version/);
});
const url = process.env.PAPER_TEST_URL;
it.skipIf(!url)(
  "serializes independent clients, isolates owners and reconciles the ledger",
  async () => {
    if (!url || !/^postgresql:\/\/[^/]+@127\.0\.0\.1:\d+\/terps_paper_test$/.test(url))
      throw Error("Disposable loopback database required");
    const { Pool } = createRequire(process.cwd() + "/packages/database/package.json")("pg");
    const pool = new Pool({ connectionString: url, max: 5 });
    try {
      const dir = "packages/database/drizzle/";
      for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
        await pool.query(await readFile(dir + file, "utf8"));
      const roles = await pool.query(
        "select rolname from pg_roles where rolname in ('anon','authenticated','service_role','paper_probe')",
      );
      if (process.env.PAPER_ACL_TEST === "1") expect(roles.rowCount).toBe(4);
      for (const role of roles.rows) {
        const permissions = await pool.query(
          "select has_sequence_privilege($1,'public.paper_events_seq_seq','USAGE,SELECT,UPDATE') as allowed",
          [role.rolname],
        );
        expect(permissions.rows[0].allowed).toBe(false);
        for (const table of ["paper_events", "paper_positions", "paper_accounts"]) {
          const access = await pool.query(
            "select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as allowed",
            [role.rolname, table],
          );
          expect(access.rows[0].allowed).toBe(false);
        }
      }
      const a = randomUUID(),
        b = randomUUID();
      for (const user of [a, b])
        await pool.query(
          "insert into users(id,telegram_user_id,first_name) values($1,$2,'Paper')",
          [user, user.slice(0, 16)],
        );
      const quote = {
        at: Date.now(),
        price: "100000000",
        band: "high",
        limit: 2,
        score: 50,
        coverage: 36,
        version: "1",
      };
      const open = {
        action: "open" as const,
        id: randomUUID(),
        margin: "100",
        side: "long" as const,
        leverage: 2,
        limit: quote.price,
      };
      const refresh = { action: "refresh" as const };
      const close = { action: "close" as const, id: open.id };
      for (const ref of [null, { ...quote, at: 1 }, { ...quote, limit: 0 }])
        await expect(transact(pool, a, open, ref)).rejects.toThrow();
      await expect(transact(pool, a, { ...open, leverage: 3 }, quote)).rejects.toThrow(/Risk/);
      const race = await Promise.allSettled([
        transact(pool, a, open, quote),
        transact(pool, a, open, quote),
      ]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await transact(pool, a, refresh, null)).cash).toBe("9899900000");
      await expect(transact(pool, b, close, quote)).rejects.toThrow(/unavailable/);
      await expect(
        transact(pool, a, { ...open, margin: "9900", id: randomUUID() }, quote),
      ).rejects.toThrow(/Insufficient/);
      const other = await transact(pool, b, refresh, quote);
      expect(other.positions).toEqual([]);
      expect(other.history.map((e) => e.kind)).toEqual(["seed"]);
      const event = (
        user: string,
        id: string | null,
        kind: string,
        amount: number,
        details = "{}",
      ) =>
        pool.query(
          "insert into paper_events(user_id,position_id,kind,amount,details) values($1,$2,$3,$4,$5)",
          [user, id, kind, amount, details],
        );
      await expect(event(a, null, "seed", 1)).rejects.toMatchObject({
        code: "23505",
        constraint: "paper_seed_once",
      });
      await expect(event(b, open.id, "close", 0)).rejects.toMatchObject({ code: "23503" });
      for (const kind of ["seed", "open", "close", "liquidation"]) {
        await expect(
          event(a, kind === "seed" ? null : open.id, kind, kind === "open" ? 1 : -1),
        ).rejects.toMatchObject({ constraint: "paper_direction" });
      }
      for (const details of ["null", "[]", "1"])
        await expect(event(a, open.id, "close", 0, details)).rejects.toMatchObject({
          constraint: "paper_details",
        });
      const defaults = { ...policy };
      try {
        Object.assign(policy, { initial: 1n, feeBps: 200n, maintenanceBps: 100n, fundingBps: 40n });
        const reloaded = await transact(pool, a, refresh, quote);
        expect(reloaded.realized).toBe("0");
        expect(reloaded.positions[0]).toMatchObject({
          model: 1,
          feeBps: 5,
          fundingBps: 1,
          maintenanceBps: 50,
          entryFee: "100000",
          mark: { maintenance: "1000000", exitFee: "100000" },
        });
      } finally {
        Object.assign(policy, defaults);
      }
      const exit = { ...quote, limit: 0, price: "110000000" };
      const results = await Promise.allSettled([
        transact(pool, a, close, exit),
        transact(pool, a, close, exit),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const view = await transact(pool, a, refresh, quote);
      expect(view.positions).toHaveLength(0);
      expect(view.history).toHaveLength(3);
      expect(view.history.reduce((n, e) => n + BigInt(e.amount), 0n)).toBe(BigInt(view.cash));
      expect((await transact(pool, b, refresh, quote)).cash).toBe(String(policy.initial));
      await transact(pool, b, open, quote);
      const loss = await transact(pool, b, refresh, { ...quote, price: "1000000" });
      expect(loss.history[0]?.kind).toBe("liquidation");
      expect(loss.cash).toBe("9899900000");
    } finally {
      await pool.end();
    }
  },
  30000,
);
