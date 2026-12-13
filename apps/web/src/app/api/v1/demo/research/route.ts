import {
  DemoMarketDataProvider,
  MarketDataError,
  normalizeSolanaTokenQuery,
} from "@terps/market-data";
import { calculateRisk, createRiskEvidenceFromMarketData } from "@terps/risk-engine";
import { tokenResearchRequestSchema } from "@terps/schemas/tokens";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function response(payload: unknown, status = 200): Response {
  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request): Promise<Response> {
  const rawQuery = new URL(request.url).searchParams.get("query");
  const parsed = tokenResearchRequestSchema.safeParse({ query: rawQuery });
  if (!parsed.success) {
    return response({ error: "Choose one of the illustrative TERPS demo cases." }, 400);
  }

  const provider = new DemoMarketDataProvider();
  const query = normalizeSolanaTokenQuery(parsed.data.query);

  if (query.startsWith("DEMO-MINT-")) {
    try {
      const token = await provider.getSolanaToken(query);
      const risk = calculateRisk(createRiskEvidenceFromMarketData(token));
      return response({ kind: "token", token, risk });
    } catch (error) {
      if (error instanceof MarketDataError && error.code === "not_found") {
        return response({ error: "No illustrative TERPS case matches that selection." }, 404);
      }
      return response({ error: "The TERPS demo case is temporarily unavailable." }, 503);
    }
  }

  const results = await provider.searchSolanaTokens(query);
  if (results.length === 0) {
    return response({ error: "Choose Ember, Wisp, or Pollen to explore the demo." }, 404);
  }

  return response({ kind: "search", query, source: "demo-fixture", results });
}
