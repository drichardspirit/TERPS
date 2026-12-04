export type ProviderStatus = "healthy" | "degraded" | "unavailable";

export interface ProviderHealth {
  readonly provider: string;
  readonly status: ProviderStatus;
  readonly checkedAt: string;
  readonly detail?: string;
}

export interface ProviderAdapter {
  readonly id: string;
  healthCheck(): Promise<ProviderHealth>;
}

export interface ProviderUsage {
  readonly inputUnits?: number;
  readonly outputUnits?: number;
  readonly estimatedCostUsd?: number;
}

export interface AnalysisRequest {
  readonly task: string;
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly outputSchema: Readonly<Record<string, unknown>>;
}

export interface AnalysisResult<Output = unknown> {
  readonly output: Output;
  readonly model: string;
  readonly usage?: ProviderUsage;
}

export interface AnalysisProvider extends ProviderAdapter {
  analyze<Output>(request: AnalysisRequest): Promise<AnalysisResult<Output>>;
}

export interface SpeechTranscriptionRequest {
  readonly audio: Uint8Array;
  readonly mimeType: string;
  readonly durationMs?: number;
  readonly languageHint?: string;
}

export interface SpeechTranscriptionResult {
  readonly transcript: string;
  readonly language?: string;
  readonly durationMs?: number;
  readonly usage?: ProviderUsage;
}

export interface SpeechToTextProvider extends ProviderAdapter {
  transcribe(request: SpeechTranscriptionRequest): Promise<SpeechTranscriptionResult>;
}

export type MarketDataSource = "coingecko" | "demo-fixture";

export interface SolanaTokenSearchCandidate {
  readonly address: string;
  readonly name: string;
  readonly symbol: string;
  readonly imageUrl: string | null;
  readonly poolAddress: string;
  readonly poolName: string;
  readonly dexName: string | null;
  readonly priceUsd: number | null;
  readonly liquidityUsd: number | null;
}

export interface SolanaTokenPool {
  readonly address: string;
  readonly name: string;
  readonly dexName: string | null;
  readonly liquidityUsd: number | null;
  readonly volume24hUsd: number | null;
  readonly priceChange24hPct: number | null;
  readonly createdAt: string | null;
}

export interface SolanaTokenMarketData {
  readonly source: MarketDataSource;
  readonly retrievedAt: string;
  readonly network: "solana";
  readonly token: {
    readonly address: string;
    readonly name: string;
    readonly symbol: string;
    readonly imageUrl: string | null;
    readonly decimals: number | null;
    readonly coingeckoId: string | null;
  };
  readonly market: {
    readonly priceUsd: number | null;
    readonly marketCapUsd: number | null;
    readonly fdvUsd: number | null;
    readonly volume24hUsd: number | null;
    readonly liquidityUsd: number | null;
    readonly priceChange24hPct: number | null;
  };
  readonly pools: readonly SolanaTokenPool[];
}

export interface TokenMarketDataProvider extends ProviderAdapter {
  searchSolanaTokens(query: string): Promise<readonly SolanaTokenSearchCandidate[]>;
  getSolanaToken(address: string): Promise<SolanaTokenMarketData>;
}
