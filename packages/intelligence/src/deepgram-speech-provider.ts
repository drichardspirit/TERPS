import type {
  ProviderHealth,
  SpeechToTextProvider,
  SpeechTranscriptionRequest,
  SpeechTranscriptionResult,
} from "@terps/domain";
import { z } from "zod";

export type DeepgramSpeechProviderOptions = {
  readonly apiKey: string;
  readonly model?: string;
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
};

export class SpeechProviderError extends Error {
  constructor(
    readonly code: "configuration" | "invalid_audio" | "unavailable" | "invalid_response",
    message: string,
  ) {
    super(message);
    this.name = "SpeechProviderError";
  }
}

const mimeTypes = new Set([
  "audio/ogg",
  "application/ogg",
  "audio/opus",
  "audio/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/x-wav",
]);

const deepgramResponseSchema = z.object({
  results: z.object({
    channels: z.array(
      z.object({
        detected_language: z.string().optional(),
        alternatives: z.array(z.object({ transcript: z.string() })),
      }),
    ),
  }),
  metadata: z.object({ duration: z.number().finite().nonnegative().optional() }).optional(),
});

export class DeepgramSpeechProvider implements SpeechToTextProvider {
  readonly id = "deepgram-pre-recorded";
  private readonly fetcher: typeof fetch;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: DeepgramSpeechProviderOptions) {
    this.fetcher = options.fetcher ?? fetch;
    this.model = options.model ?? "nova-3";
    this.timeoutMs = options.timeoutMs ?? 30_000;
    if (!options.apiKey.trim()) {
      throw new SpeechProviderError("configuration", "Deepgram API key is not configured");
    }
    if (!this.model.trim()) {
      throw new SpeechProviderError("configuration", "Deepgram model is not configured");
    }
  }

  async healthCheck(): Promise<ProviderHealth> {
    return {
      provider: this.id,
      status: "healthy",
      checkedAt: new Date().toISOString(),
      detail: "Configuration is present; no audio was sent",
    };
  }

  async transcribe(request: SpeechTranscriptionRequest): Promise<SpeechTranscriptionResult> {
    const mimeType = request.mimeType.toLowerCase().split(";")[0]?.trim() ?? "audio/ogg";
    if (request.audio.byteLength === 0 || request.audio.byteLength > 20 * 1024 * 1024) {
      throw new SpeechProviderError(
        "invalid_audio",
        "Voice message size is outside the supported limit",
      );
    }
    if (!mimeTypes.has(mimeType)) {
      throw new SpeechProviderError("invalid_audio", "Voice message format is not supported");
    }

    const url = new URL("https://api.deepgram.com/v1/listen");
    url.searchParams.set("model", this.model);
    url.searchParams.set("smart_format", "true");
    url.searchParams.set("detect_language", "true");

    let response: Response;
    let audioBuffer: ArrayBuffer | undefined;
    try {
      audioBuffer = new ArrayBuffer(request.audio.byteLength);
      new Uint8Array(audioBuffer).set(request.audio);
      response = await this.fetcher(url, {
        method: "POST",
        headers: {
          authorization: `Token ${this.options.apiKey}`,
          "content-type": mimeType,
          accept: "application/json",
        },
        body: audioBuffer,
        cache: "no-store",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new SpeechProviderError(
        "unavailable",
        "The transcription provider could not be reached",
      );
    } finally {
      if (audioBuffer) new Uint8Array(audioBuffer).fill(0);
    }

    if (!response.ok) {
      throw new SpeechProviderError("unavailable", "The transcription provider returned an error");
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new SpeechProviderError(
        "invalid_response",
        "The transcription provider returned invalid JSON",
      );
    }
    const parsed = deepgramResponseSchema.safeParse(payload);
    const transcript = parsed.success
      ? parsed.data.results.channels[0]?.alternatives[0]?.transcript.trim()
      : undefined;
    if (!parsed.success || !transcript) {
      throw new SpeechProviderError(
        "invalid_response",
        "The transcription provider returned no transcript",
      );
    }

    const durationMs = parsed.data.metadata?.duration
      ? Math.round(parsed.data.metadata.duration * 1_000)
      : request.durationMs;
    const language = parsed.data.results.channels[0]?.detected_language;
    return {
      transcript,
      ...(language ? { language } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(durationMs !== undefined ? { usage: { inputUnits: durationMs } } : {}),
    };
  }
}
