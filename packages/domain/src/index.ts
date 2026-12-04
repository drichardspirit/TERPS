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
