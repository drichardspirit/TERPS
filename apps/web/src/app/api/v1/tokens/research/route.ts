import {
  CoinGeckoMarketDataProvider,
  DemoMarketDataProvider,
  isSolanaTokenAddress,
  MarketDataError,
  normalizeSolanaTokenQuery,
} from "@terps/market-data";
import { calculateRisk, createRiskEvidenceFromMarketData } from "@terps/risk-engine";
import { parseEnvironment } from "@terps/schemas";
import { tokenResearchRequestSchema } from "@terps/schemas/tokens";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, getAuthRepository, resolveAuthSession } from "@/lib/auth";

export const runtime = "nodejs";

function errorResponse(error: MarketDataError): Response {
  const responseByCode = {
    configuration: {
      status: 503,
      message: "Market data is not configured on this server.",
    },
    not_found: { status: 404, message: "No matching Solana market data was found." },
    rate_limited: {
      status: 429,
      message: "The market data request limit was reached. Try again shortly.",
    },
    invalid_response: {
      status: 502,
      message: "The market data provider returned an invalid response.",
    },
    unavailable: { status: 503, message: "The market data provider is temporarily unavailable." },
  } as const;
  const mapped = responseByCode[error.code];
  return NextResponse.json({ error: mapped.message }, { status: mapped.status });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const environment = parseEnvironment(process.env);
    const cookieStore = await cookies();
    const session = await resolveAuthSession(
      cookieStore.get(AUTH_COOKIE_NAME)?.value,
      getAuthRepository(),
      new Date(),
      environment,
    );
    if (!session) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const parsedRequest = tokenResearchRequestSchema.safeParse(body);
    if (!parsedRequest.success) {
      return NextResponse.json(
        { error: "Enter a Solana token address, name, or ticker." },
        { status: 400 },
      );
    }

    const provider =
      session.user.provider === "local-demo"
        ? new DemoMarketDataProvider()
        : new CoinGeckoMarketDataProvider(
            environment.COINGECKO_API_KEY
              ? {
                  apiKey: environment.COINGECKO_API_KEY,
                  plan: environment.COINGECKO_API_PLAN,
                }
              : { plan: environment.COINGECKO_API_PLAN },
          );
    const query = normalizeSolanaTokenQuery(parsedRequest.data.query);
    if (new URL(request.url).searchParams.get("view") === "hourly") {
      if (
        session.user.provider !== "telegram" ||
        !(provider instanceof CoinGeckoMarketDataProvider) ||
        !isSolanaTokenAddress(query)
      ) {
        return NextResponse.json(
          { error: "A verified session and Solana mint are required." },
          { status: 400 },
        );
      }
      return NextResponse.json(await provider.hourlyPrices(query), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const isDemoFixtureId = provider.id === "demo-fixture" && query.startsWith("DEMO-MINT-");
    if (isSolanaTokenAddress(query) || isDemoFixtureId) {
      const token = await provider.getSolanaToken(query);
      const risk = calculateRisk(createRiskEvidenceFromMarketData(token));
      return NextResponse.json(
        { kind: "token", token, risk },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const results = await provider.searchSolanaTokens(query);
    const source = provider.id === "demo-fixture" ? "demo-fixture" : "coingecko";
    return NextResponse.json(
      { kind: "search", query, source, results },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof MarketDataError) return errorResponse(error);
    return NextResponse.json({ error: "Unable to retrieve market data." }, { status: 503 });
  }
}
