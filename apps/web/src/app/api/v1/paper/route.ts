import { getDatabaseConnection } from "@terps/database";
import { CoinGeckoMarketDataProvider } from "@terps/market-data";
import { calculateRisk, createRiskEvidenceFromMarketData } from "@terps/risk-engine";
import { riskReportSchema, tokenMarketDataSchema } from "@terps/schemas/tokens";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, getAuthRepository, resolveAuthSession } from "@/lib/auth";
import { cap, ensure, fresh, mint, type Order, Refusal, units } from "@/lib/paper";
import { type Quote, transact } from "@/lib/paper-store";

function parse(body: unknown): Order {
  ensure(body && typeof body === "object", "Invalid order");
  const b = body as Record<string, unknown>;
  if (b.action === "refresh") return { action: "refresh" };
  ensure(
    typeof b.id === "string" &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.id),
    "Invalid ID",
  );
  if (b.action === "close") return { action: "close", id: b.id };
  ensure(
    b.action === "open" &&
      (b.side === "long" || b.side === "short") &&
      typeof b.margin === "string" &&
      typeof b.leverage === "number" &&
      typeof b.limit === "string",
    "Invalid order",
  );
  return {
    action: "open",
    side: b.side,
    id: b.id,
    margin: b.margin,
    leverage: b.leverage,
    limit: b.limit,
  };
}
export async function POST(request: Request) {
  try {
    if (
      request.headers.get("origin") !==
        new URL(request.url).protocol + "//" + request.headers.get("host") ||
      request.headers.get("content-type") !== "application/json"
    )
      return Response.json({ error: "Invalid origin or content type" }, { status: 403 });
    const session = await resolveAuthSession(
      (await cookies()).get(AUTH_COOKIE_NAME)?.value,
      getAuthRepository(),
      new Date(),
    );
    if (session?.user.provider !== "telegram")
      return Response.json({ error: "Open TERPS in Telegram to sign in." }, { status: 401 });
    const order = parse(await request.json().catch(() => null));
    let quote: Quote | null = null;
    let evidence: unknown = null;
    if (process.env.COINGECKO_API_KEY && process.env.MARKET_DATA_PROVIDER !== "demo-fixture") {
      const provider = new CoinGeckoMarketDataProvider({
        apiKey: process.env.COINGECKO_API_KEY,
        plan: process.env.COINGECKO_API_PLAN === "pro" ? "pro" : "demo",
      });
      const [ref, snapshot] = await Promise.all([
        provider.getSolReference().catch(() => null),
        provider.getSolanaToken(mint).catch(() => null),
      ]);
      if (ref && fresh(ref.at, Date.now())) {
        quote = {
          price: String(units(ref.price)),
          at: ref.at,
          limit: 0,
          score: null,
          band: "unavailable",
          coverage: 0,
          version: "",
        };
        if (
          snapshot &&
          snapshot.token.address === mint &&
          snapshot.source === "coingecko" &&
          fresh(Date.parse(snapshot.retrievedAt), Date.now()) &&
          tokenMarketDataSchema.safeParse(snapshot).success
        ) {
          try {
            const risk = riskReportSchema.parse(
              calculateRisk(createRiskEvidenceFromMarketData(snapshot)),
            );
            if (
              !risk.illustrativeEvidence &&
              risk.coveragePercent > 0 &&
              snapshot.market.liquidityUsd &&
              snapshot.market.liquidityUsd > 0 &&
              snapshot.market.priceUsd &&
              snapshot.market.priceUsd > 0
            ) {
              evidence = { risk, mint, retrievedAt: snapshot.retrievedAt };
              quote = {
                ...quote,
                score: risk.score,
                band: risk.band,
                limit: cap(risk.band),
                coverage: risk.coveragePercent,
                version: risk.algorithmVersion,
              };
            }
          } catch {
            /* A valid price still permits settlement. */
          }
        }
      }
    }
    return Response.json(
      await transact(getDatabaseConnection().pool, session.user.id, order, quote, evidence),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return e instanceof Refusal
      ? Response.json({ error: e.message }, { status: 409 })
      : Response.json(
          { error: "Sandbox unavailable. Refresh to check your balance." },
          { status: 503 },
        );
  }
}
