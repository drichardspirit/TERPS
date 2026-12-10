import type {
  AnalysisProvider,
  AnalysisRequest,
  AnalysisResult,
  ProviderHealth,
} from "@terps/domain";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function classify(userText: string, previousTokenAddress: string | null): unknown {
  const address = userText.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)?.[0];
  const extracted = userText.match(
    /(?:analy[sz]e|research|check|about|did)\s+(?:(?:this|the)\s+)?(?:token\s+)?([A-Za-z0-9._-]{1,32})/i,
  )?.[1];
  const reserved = new Set(["this", "the", "token", "it", "and", "why"]);
  const query = address ?? (extracted && !reserved.has(extracted.toLowerCase()) ? extracted : "");
  if (!query && previousTokenAddress && /\b(why|risk|explain|compare|move)\b/i.test(userText)) {
    return { kind: "question", query: "", question: userText };
  }
  if (query) return { kind: "research", query, question: userText };
  if (userText.trim().split(/\s+/).length === 1) {
    return { kind: "research", query: userText.trim(), question: userText };
  }
  return { kind: "help", query: "", question: userText };
}

export class MockAnalysisProvider implements AnalysisProvider {
  readonly id = "mock-analysis";

  async healthCheck(): Promise<ProviderHealth> {
    return {
      provider: this.id,
      status: "healthy",
      checkedAt: new Date().toISOString(),
      detail: "Development-only deterministic mock; no external AI request is made",
    };
  }

  async analyze<Output>(request: AnalysisRequest): Promise<AnalysisResult<Output>> {
    const evidence = asRecord(request.evidence) ?? {};
    const value = request.task.startsWith("Classify the user's read-only")
      ? classify(
          typeof evidence.userText === "string" ? evidence.userText : "",
          typeof evidence.previousTokenAddress === "string" ? evidence.previousTokenAddress : null,
        )
      : {
          interpretation:
            "Development mock only: no AI interpretation was generated. Use the verified market facts displayed separately.",
        };
    return { output: value as Output, model: "deterministic-mock" };
  }
}
