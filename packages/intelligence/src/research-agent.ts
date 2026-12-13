import type {
  AnalysisProvider,
  SolanaTokenMarketData,
  TokenMarketDataProvider,
} from "@terps/domain";
import {
  isSolanaTokenAddress,
  MarketDataError,
  normalizeSolanaTokenQuery,
} from "@terps/market-data";
import { calculateRisk, createRiskEvidenceFromMarketData } from "@terps/risk-engine";
import { riskReportSchema, tokenMarketDataSchema } from "@terps/schemas/tokens";
import {
  RESEARCH_NARRATIVE_JSON_SCHEMA,
  researchNarrativeSchema,
  TOKEN_INTENT_JSON_SCHEMA,
  type TokenIntent,
  tokenIntentSchema,
} from "./schemas.js";

export type TokenResearchAgentOptions = {
  readonly marketData: TokenMarketDataProvider;
  readonly analysis?: AnalysisProvider;
  readonly now?: () => Date;
};

export type TokenResearchAgentResult =
  | { readonly kind: "help"; readonly message: string }
  | { readonly kind: "need_token"; readonly message: string }
  | { readonly kind: "capability_limit"; readonly message: string }
  | { readonly kind: "no_match"; readonly query: string; readonly message: string }
  | {
      readonly kind: "research";
      readonly question: string;
      readonly token: SolanaTokenMarketData;
      readonly risk: ReturnType<typeof calculateRisk>;
      readonly interpretation: string;
      readonly analysisMode: "provider" | "disabled";
    };

const helpMessage =
  "Send a Solana token address, ticker, name, or supported token link with a question such as “Analyze BONK” or “Why did it move?”. TERPS returns research only.";
const capabilityMessage =
  "TERPS is in research-only mode. It cannot connect a trading workflow, prepare, or execute a trade in this milestone.";
const fallbackInterpretation =
  "The available market snapshot does not establish a cause. Review the verified price, volume, liquidity, and risk evidence below.";

function containsQuery(userText: string, query: string): boolean {
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(query)) return userText.includes(query);
  const normalizedText = userText.toLocaleLowerCase();
  const normalizedQuery = query.toLocaleLowerCase();
  for (
    let index = normalizedText.indexOf(normalizedQuery);
    index >= 0;
    index = normalizedText.indexOf(normalizedQuery, index + 1)
  ) {
    const before = normalizedText[index - 1];
    const after = normalizedText[index + normalizedQuery.length];
    const queryStartsWithWordCharacter = /^[\p{L}\p{N}]/u.test(normalizedQuery);
    const queryEndsWithWordCharacter = /[\p{L}\p{N}]$/u.test(normalizedQuery);
    if (
      (!queryStartsWithWordCharacter || before === undefined || !/[\p{L}\p{N}]/u.test(before)) &&
      (!queryEndsWithWordCharacter || after === undefined || !/[\p{L}\p{N}]/u.test(after))
    ) {
      return true;
    }
  }
  return false;
}

function isContextReference(query: string): boolean {
  return /^(?:it|this|that|the token|this token|that token|it again)$/i.test(query.trim());
}

function ruleBasedIntent(userText: string, previousTokenAddress?: string): TokenIntent {
  const text = userText.trim();
  if (/^\/?(?:start|help|privacy)(?:@[a-z0-9_]+)?$/i.test(text)) {
    return { kind: "help", query: "", question: text };
  }

  const normalized = normalizeSolanaTokenQuery(text);
  if (normalized !== text && isSolanaTokenAddress(normalized)) {
    return { kind: "research", query: normalized, question: text };
  }
  const address = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)?.[0];
  if (address) return { kind: "research", query: address, question: text };

  if (
    previousTokenAddress &&
    isPronounFollowUp(text) &&
    /\b(?:why|what|how|risk|price|explain|compare|move|change)\b/i.test(text)
  ) {
    return { kind: "question", query: previousTokenAddress, question: text };
  }

  const queryPatterns = [
    /\b(?:analy[sz]e|research|check|look up|find|tell me about)\s+(.+?)(?=\s+(?:and|then)\s+(?:tell|explain|show|compare|summarize)\b|[?.!]*$)/i,
    /\b(?:price|risk|market|liquidity|volume)\s+(?:of|for)\s+(.+?)[?.!]*$/i,
    /\bwhy did\s+(.+?)\s+(?:move|change|pump|dump)(?:\s+today)?[?.!]*$/i,
    /\bwhat about\s+(.+?)[?.!]*$/i,
  ];
  let query = queryPatterns
    .map((pattern) => text.match(pattern)?.[1])
    .find(Boolean)
    ?.trim();
  if (!query && text.split(/\s+/).length <= 4 && !/^(?:what|why|how|can|please)\b/i.test(text)) {
    query = text;
  }
  if (!query) return { kind: "question", query: "", question: text };

  query = query
    .replace(/\s+(?:today|please)$/i, "")
    .replace(/[?.!,;:]+$/g, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .trim();
  if (isContextReference(query) && previousTokenAddress) query = previousTokenAddress;
  if (!query || query.length > 100 || /^(?:this|that|the token)$/i.test(query)) {
    return { kind: "question", query: "", question: text };
  }
  return { kind: "research", query, question: text };
}

function isPronounFollowUp(text: string): boolean {
  return /\b(?:it|its|this|that|the token|this token|that token)\b/i.test(text);
}

function hasControlText(value: string): boolean {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 32 || codePoint === 127;
  });
}

function isTradeRequest(value: string): boolean {
  return /\b(short|long|buy|sell|trade|leverage|perpetual|perp|position size)\b/i.test(value);
}

function summarizeMarketData(token: SolanaTokenMarketData): Readonly<Record<string, unknown>> {
  return {
    source: token.source,
    retrievedAt: token.retrievedAt,
    token: { name: token.token.name, symbol: token.token.symbol },
    market: token.market,
    pools: token.pools.slice(0, 3).map((pool) => ({
      name: pool.name,
      dexName: pool.dexName,
      liquidityUsd: pool.liquidityUsd,
      volume24hUsd: pool.volume24hUsd,
      priceChange24hPct: pool.priceChange24hPct,
      createdAt: pool.createdAt,
    })),
  };
}

export class TokenResearchAgent {
  private readonly now: () => Date;

  constructor(private readonly options: TokenResearchAgentOptions) {
    this.now = options.now ?? (() => new Date());
  }

  async answer(userText: string, previousTokenAddress?: string): Promise<TokenResearchAgentResult> {
    const text = userText.trim();
    if (!text || text.length > 4_096) return { kind: "need_token", message: helpMessage };
    if (hasControlText(text)) return { kind: "need_token", message: helpMessage };
    if (isTradeRequest(text)) return { kind: "capability_limit", message: capabilityMessage };

    let intent: TokenIntent;
    if (this.options.analysis) {
      const intentResult = await this.options.analysis.analyze<unknown>({
        task: "Classify the user's read-only Solana token research request. Extract only a query that appears verbatim in the supplied userText. If the message is a follow-up that names no token, leave query empty so the application can use the existing token context. Never invent a mint address or ticker.",
        evidence: { userText: text, previousTokenAddress: previousTokenAddress ?? null },
        outputSchema: TOKEN_INTENT_JSON_SCHEMA,
      });
      const parsedIntent = tokenIntentSchema.safeParse(intentResult.output);
      if (!parsedIntent.success) return { kind: "need_token", message: helpMessage };
      intent = parsedIntent.data;
    } else {
      intent = ruleBasedIntent(text, previousTokenAddress);
    }
    if (intent.kind === "help") return { kind: "help", message: helpMessage };

    const trustedQuestion =
      intent.question && containsQuery(text, intent.question.trim())
        ? intent.question.trim()
        : text;

    let query = intent.query.trim();
    if (query && !containsQuery(text, query)) {
      return { kind: "need_token", message: helpMessage };
    }
    if (
      (!query || isContextReference(query)) &&
      intent.kind === "question" &&
      previousTokenAddress &&
      isPronounFollowUp(text)
    ) {
      query = previousTokenAddress;
    }
    if (!query) return { kind: "need_token", message: helpMessage };

    let token: SolanaTokenMarketData;
    try {
      token = await this.resolveToken(query);
    } catch (error) {
      if (error instanceof MarketDataError && error.code === "not_found") {
        return {
          kind: "no_match",
          query,
          message:
            "No matching Solana token market was found. Check the address or try another ticker.",
        };
      }
      throw error;
    }

    const verifiedToken = tokenMarketDataSchema.parse(token) as SolanaTokenMarketData;
    const risk = riskReportSchema.parse(
      calculateRisk(createRiskEvidenceFromMarketData(verifiedToken, this.now().toISOString())),
    );
    let interpretation: string;
    if (!this.options.analysis) {
      interpretation =
        "AI is not configured in this temporary research mode. No AI interpretation was generated; use the sourced market data and deterministic risk factors shown here.";
    } else {
      const narrativeResult = await this.options.analysis.analyze<unknown>({
        task: "Answer the user's read-only research question in at most two short sentences. Use only the verified market snapshot supplied here. A single 24-hour snapshot does not prove why a price moved; say when the available evidence cannot establish a cause. Do not include digits, prices, percentages, scores, predictions, trade instructions, or facts that are not in the evidence. The numeric market facts and deterministic risk report are displayed separately by the application.",
        evidence: {
          question: trustedQuestion,
          marketSnapshot: summarizeMarketData(verifiedToken),
        },
        outputSchema: RESEARCH_NARRATIVE_JSON_SCHEMA,
      });
      const narrative = researchNarrativeSchema.safeParse(narrativeResult.output);
      const narrativeIsTradeInstruction =
        narrative.success &&
        /\b(?:buy|sell|short|long|leverage|trade|trading|perpetual|perp|position|enter|open|close|exit|hold|swap)\b/i.test(
          narrative.data.interpretation,
        );
      const narrativeHasControlText =
        narrative.success && hasControlText(narrative.data.interpretation);
      interpretation =
        this.options.analysis.id === "mock-analysis"
          ? "Development mock only: no AI interpretation was generated. Use the verified data and deterministic risk factors shown separately."
          : narrative.success &&
              !/\d/.test(narrative.data.interpretation) &&
              !narrativeIsTradeInstruction &&
              !narrativeHasControlText
            ? narrative.data.interpretation
            : fallbackInterpretation;
    }

    return {
      kind: "research",
      question: trustedQuestion,
      token: verifiedToken,
      risk,
      interpretation,
      analysisMode: this.options.analysis ? "provider" : "disabled",
    };
  }

  private async resolveToken(query: string): Promise<SolanaTokenMarketData> {
    const normalized = normalizeSolanaTokenQuery(query);
    if (isSolanaTokenAddress(normalized) || normalized.startsWith("DEMO-MINT-")) {
      return this.options.marketData.getSolanaToken(normalized);
    }
    const candidates = await this.options.marketData.searchSolanaTokens(normalized);
    const first = candidates[0];
    if (!first) throw new MarketDataError("not_found", "No matching Solana token was found");
    return this.options.marketData.getSolanaToken(first.address);
  }
}
