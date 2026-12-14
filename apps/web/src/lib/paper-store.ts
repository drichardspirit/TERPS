import type { DatabaseConnection } from "@terps/database";
import {
  ensure,
  fresh,
  markPosition,
  type Order,
  openingTerms,
  type PaperView,
  type Position,
  policy,
  units,
} from "./paper";
export type Quote = NonNullable<PaperView["quote"]>;
export async function transact(
  pool: DatabaseConnection["pool"],
  user: string,
  order: Order,
  reference: Quote | null,
  evidence: unknown = null,
): Promise<PaperView> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const created = await db.query(
      "insert into public.paper_accounts(user_id,cash,initial_cash) values($1,$2,$2) on conflict do nothing",
      [user, policy.initial],
    );
    const account = (
      await db.query("select * from public.paper_accounts where user_id=$1 for update", [user])
    ).rows[0];
    const now = Date.now();
    const quote =
      reference &&
      fresh(reference.at, now) &&
      reference.at >= Number(account.last_trade) &&
      BigInt(reference.price) > 0n
        ? reference
        : null;
    let cash = BigInt(account.cash);
    async function record(kind: string, id: string | null, amount: bigint, details: unknown) {
      await db.query(
        "insert into public.paper_events(user_id,position_id,kind,amount,details) values($1,$2,$3,$4,$5)",
        [user, id, kind, amount, details],
      );
    }
    if (created.rowCount) await record("seed", null, cash, {});
    const positions: PaperView["positions"] = [];
    const rows = await db.query(
      'select id,side,margin,leverage,entry,opened,model,fee_bps as "feeBps",funding_bps as "fundingBps",maintenance_bps as "maintenanceBps",funding_ms as "fundingMs",entry_fee as "entryFee" from public.paper_positions where user_id=$1 and closed is null order by opened desc',
      [user],
    );
    if (order.action === "close")
      ensure(
        rows.rows.some((row) => row.id === order.id),
        "Position unavailable or already closed.",
      );
    if (order.action !== "refresh") ensure(quote, "Fresh pricing unavailable. Refresh and retry.");
    for (const row of rows.rows) {
      const p: Position = { ...row, opened: Number(row.opened) };
      const mark = quote ? markPosition(p, BigInt(quote.price), now) : null;
      if (mark && quote && (mark.liquidated || (order.action === "close" && order.id === p.id))) {
        cash += BigInt(mark.payout);
        await db.query(
          "update public.paper_positions set closed=$3 where user_id=$1 and id=$2 and closed is null",
          [user, p.id, now],
        );
        await record(mark.liquidated ? "liquidation" : "close", p.id, BigInt(mark.payout), {
          ...p,
          ...mark,
          price: quote.price,
          tradeTime: quote.at,
        });
      } else positions.push({ ...p, mark });
    }
    if (order.action === "open" && quote) {
      ensure(
        quote.limit > 0 &&
          Number.isInteger(order.leverage) &&
          order.leverage >= 1 &&
          order.leverage <= quote.limit,
        "Risk limit changed. Refresh and preview again.",
      );
      ensure(order.limit === quote.price, "Reference price changed. Refresh and preview again.");
      const margin = units(order.margin);
      ensure(
        margin >= 1000000n && positions.length < 20,
        "Minimum margin is 1 USDC. Maximum 20 open positions.",
      );
      const p: Position = {
        id: order.id,
        side: order.side,
        margin: String(margin),
        leverage: order.leverage,
        entry: quote.price,
        opened: now,
        ...openingTerms(margin, order.leverage),
      };
      const mark = markPosition(p, BigInt(p.entry), now);
      const cost = margin + BigInt(mark.entryFee);
      ensure(cost <= cash, "Insufficient virtual USDC.");
      const added = await db.query(
        "insert into public.paper_positions(user_id,id,side,margin,leverage,entry,opened,model,fee_bps,funding_bps,maintenance_bps,funding_ms,entry_fee) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict do nothing",
        [
          user,
          p.id,
          p.side,
          margin,
          p.leverage,
          p.entry,
          now,
          p.model,
          p.feeBps,
          p.fundingBps,
          p.maintenanceBps,
          p.fundingMs,
          p.entryFee,
        ],
      );
      ensure(added.rowCount, "Order already submitted. Refresh your portfolio.");
      cash -= cost;
      await record("open", p.id, -cost, { ...p, entryFee: mark.entryFee, quote, evidence });
      positions.unshift({ ...p, mark });
    }
    await db.query(
      "update public.paper_accounts set cash=$2,last_trade=coalesce($3,last_trade) where user_id=$1",
      [user, cash, quote?.at ?? null],
    );
    const history = (
      await db.query(
        "select kind,amount,at,details-'evidence' as details from public.paper_events where user_id=$1 order by seq desc limit 50",
        [user],
      )
    ).rows;
    await db.query("COMMIT");
    return {
      cash: String(cash),
      quote,
      positions,
      history,
      realized: String(
        cash +
          positions.reduce((sum, p) => sum + BigInt(p.margin) + BigInt(p.entryFee), 0n) -
          BigInt(account.initial_cash),
      ),
    };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
