import type {
  AnalysisProvider,
  AnalysisRequest,
  AnalysisResult,
  ProviderHealth,
} from "@terps/domain";
import { DemoMarketDataProvider } from "@terps/market-data";
import { calculateRisk, createRiskEvidenceFromMarketData } from "@terps/risk-engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TokenResearchAgent } from "./research-agent.js";

const demoAddress = "DEMO-MINT-EMBER-001";

class ScriptedAnalysisProvider implements AnalysisProvider {
  readonly id = "test-analysis";
  readonly requests: AnalysisRequest[] = [];
  readonly outputs: unknown[] = [];

  async healthCheck(): Promise<ProviderHealth> {
    return { provider: this.id, status: "healthy", checkedAt: new Date().toISOString() };
  }

  async analyze<Output>(request: AnalysisRequest): Promise<AnalysisResult<Output>> {
    this.requests.push(request);
    return { output: this.outputs.shift() as Output, model: "test-model" };
  }
}

describe("TokenResearchAgent", () => {
  let analysis: ScriptedAnalysisProvider;
  let marketData: DemoMarketDataProvider;
  let agent: TokenResearchAgent;

  beforeEach(() => {
    analysis = new ScriptedAnalysisProvider();
    marketData = new DemoMarketDataProvider();
    agent = new TokenResearchAgent({
      analysis,
      marketData,
    });
  });

  it("validates natural-language intent, resolves a token, and preserves deterministic risk", async () => {
    analysis.outputs.push(
      { kind: "research", query: "EMBER", question: "Is EMBER risky?" },
      { interpretation: "The token received score 0 in my view.", score: 0 },
    );

    const result = await agent.answer("Analyze EMBER and tell me if it is risky.");

    expect(result.kind).toBe("research");
    if (result.kind !== "research") throw new Error("Expected research result");
    expect(result.token.token.address).toBe(demoAddress);
    const expectedRisk = calculateRisk(
      createRiskEvidenceFromMarketData(result.token, result.risk.evaluatedAt),
    );
    expect(result.risk).toEqual(expectedRisk);
    expect(result.interpretation).toContain("does not establish a cause");
    expect(analysis.requests[1]?.evidence).toHaveProperty("marketSnapshot");
    expect(analysis.requests[1]?.evidence).not.toHaveProperty("risk");
  });

  it("refuses model-invented token queries that do not occur in the user's text", async () => {
    analysis.outputs.push({ kind: "research", query: "POLLEN", question: "Analyze this" });
    const search = vi.spyOn(marketData, "searchSolanaTokens");

    const result = await agent.answer("Analyze EMBER.");

    expect(result.kind).toBe("need_token");
    expect(search).not.toHaveBeenCalled();
  });

  it("does not accept a ticker that appears only inside a different word", async () => {
    analysis.outputs.push({ kind: "research", query: "BER", question: "Analyze EMBER" });
    const search = vi.spyOn(marketData, "searchSolanaTokens");

    const result = await agent.answer("Analyze EMBER");

    expect(result.kind).toBe("need_token");
    expect(search).not.toHaveBeenCalled();
  });

  it("requires exact address casing to avoid looking up a different base58 mint", async () => {
    const mintAddress = "So11111111111111111111111111111111111111112";
    analysis.outputs.push({
      kind: "research",
      query: mintAddress.toLowerCase(),
      question: `Analyze ${mintAddress}`,
    });
    const getToken = vi.spyOn(marketData, "getSolanaToken");

    const result = await agent.answer(`Analyze ${mintAddress}`);

    expect(result.kind).toBe("need_token");
    expect(getToken).not.toHaveBeenCalled();
  });

  it("uses prior token context for pronoun-only follow-up questions", async () => {
    analysis.outputs.push(
      { kind: "question", query: "it", question: "Why did it move?" },
      { interpretation: "A single snapshot cannot establish what caused the move." },
    );
    const getToken = vi.spyOn(marketData, "getSolanaToken");

    const result = await agent.answer("Why did it move?", demoAddress);

    expect(result.kind).toBe("research");
    expect(getToken).toHaveBeenCalledWith(demoAddress);
  });

  it("does not attach prior context to an unrelated question without a token reference", async () => {
    analysis.outputs.push({ kind: "question", query: "", question: "What is the market doing?" });

    const result = await agent.answer("What is the market doing?", demoAddress);

    expect(result.kind).toBe("need_token");
  });

  it("never sends a trading request to the analysis provider", async () => {
    const result = await agent.answer("Can you short EMBER at 5x?");
    expect(result).toMatchObject({ kind: "capability_limit" });
    expect(analysis.requests).toHaveLength(0);
  });

  it("replaces a generated trade instruction with a neutral fallback", async () => {
    analysis.outputs.push(
      { kind: "research", query: "EMBER", question: "Analyze EMBER" },
      { interpretation: "You should long this token." },
    );

    const result = await agent.answer("Analyze EMBER");

    expect(result.kind).toBe("research");
    if (result.kind !== "research") throw new Error("Expected research result");
    expect(result.interpretation).toContain("does not establish a cause");
    expect(result.interpretation).not.toContain("long this token");
  });
});
