import type {
  ProviderHealth,
  SpeechToTextProvider,
  SpeechTranscriptionRequest,
  SpeechTranscriptionResult,
} from "@terps/domain";

/** A fixed, visibly labeled local-only fixture; it does not inspect or send audio anywhere. */
export class MockSpeechToTextProvider implements SpeechToTextProvider {
  readonly id = "mock-speech";

  async healthCheck(): Promise<ProviderHealth> {
    return {
      provider: this.id,
      status: "healthy",
      checkedAt: new Date().toISOString(),
      detail: "Fixed local demo transcript; audio is not sent to a provider",
    };
  }

  async transcribe(request: SpeechTranscriptionRequest): Promise<SpeechTranscriptionResult> {
    return {
      transcript: "Analyze EMBER",
      language: "en",
      ...(request.durationMs !== undefined ? { durationMs: request.durationMs } : {}),
      usage: { inputUnits: 0, outputUnits: 0, estimatedCostUsd: 0 },
    };
  }
}
