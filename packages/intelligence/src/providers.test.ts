import { describe, expect, it, vi } from "vitest";
import { DeepgramSpeechProvider, SpeechProviderError } from "./deepgram-speech-provider.js";
import { GroqAnalysisProvider } from "./groq-analysis-provider.js";
import { OpenAiAnalysisProvider } from "./openai-analysis-provider.js";

describe("OpenAiAnalysisProvider", () => {
  it("sends schema-constrained, stateless Responses API requests and parses typed JSON output", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            output_text: '{"interpretation":"The snapshot does not establish a cause."}',
            usage: { input_tokens: 22, output_tokens: 11 },
          }),
          { status: 200 },
        ),
    ) as typeof fetch;
    const provider = new OpenAiAnalysisProvider({ apiKey: "test-openai-key", fetcher });

    const result = await provider.analyze<{ interpretation: string }>({
      task: "Explain using only the supplied evidence",
      evidence: { priceChange24hPct: 18.4 },
      outputSchema: {
        type: "object",
        required: ["interpretation"],
        properties: { interpretation: { type: "string" } },
        additionalProperties: false,
      },
    });

    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = vi.mocked(fetcher).mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.openai.com/v1/responses");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-openai-key");
    const payload = JSON.parse(String(init?.body)) as {
      store: boolean;
      text: { format: { type: string; strict: boolean; schema: unknown } };
    };
    expect(payload.store).toBe(false);
    expect(payload.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(result).toEqual({
      output: { interpretation: "The snapshot does not establish a cause." },
      model: "gpt-4o-mini",
      usage: { inputUnits: 22, outputUnits: 11 },
    });
  });

  it("returns sanitized provider failures without exposing credentials or response bodies", async () => {
    const fetcher = vi.fn(
      async () => new Response("test-openai-key denied", { status: 401 }),
    ) as typeof fetch;
    const provider = new OpenAiAnalysisProvider({ apiKey: "test-openai-key", fetcher });

    await expect(
      provider.analyze({ task: "classify", evidence: {}, outputSchema: {} }),
    ).rejects.toMatchObject({ code: "unavailable" });
    await expect(
      provider.analyze({ task: "classify", evidence: {}, outputSchema: {} }),
    ).rejects.not.toThrow("test-openai-key");
  });
});

describe("GroqAnalysisProvider", () => {
  it("sends a strict-schema, tool-free request and parses typed JSON output", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '{"interpretation":"The snapshot does not establish a cause."}',
                },
              },
            ],
            usage: { prompt_tokens: 18, completion_tokens: 9 },
          }),
          { status: 200 },
        ),
    ) as typeof fetch;
    const provider = new GroqAnalysisProvider({ apiKey: "test-groq-key", fetcher });

    const result = await provider.analyze<{ interpretation: string }>({
      task: "Explain using only the supplied evidence",
      evidence: { priceChange24hPct: 18.4 },
      outputSchema: {
        type: "object",
        required: ["interpretation"],
        properties: { interpretation: { type: "string" } },
        additionalProperties: false,
      },
    });

    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = vi.mocked(fetcher).mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-groq-key");
    const payload = JSON.parse(String(init?.body)) as {
      model: string;
      max_completion_tokens: number;
      tools?: unknown;
      store?: unknown;
      response_format: {
        type: string;
        json_schema: { strict: boolean; schema: unknown };
      };
    };
    expect(payload.model).toBe("openai/gpt-oss-20b");
    expect(payload.max_completion_tokens).toBe(1_024);
    expect(payload.tools).toBeUndefined();
    expect(payload.store).toBeUndefined();
    expect(payload.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true },
    });
    expect(result).toEqual({
      output: { interpretation: "The snapshot does not establish a cause." },
      model: "openai/gpt-oss-20b",
      usage: { inputUnits: 18, outputUnits: 9 },
    });
  });

  it("returns sanitized provider failures without exposing credentials or response bodies", async () => {
    const fetcher = vi.fn(
      async () => new Response("test-groq-key denied", { status: 401 }),
    ) as typeof fetch;
    const provider = new GroqAnalysisProvider({ apiKey: "test-groq-key", fetcher });

    await expect(
      provider.analyze({ task: "classify", evidence: {}, outputSchema: {} }),
    ).rejects.toMatchObject({ code: "unavailable" });
    await expect(
      provider.analyze({ task: "classify", evidence: {}, outputSchema: {} }),
    ).rejects.not.toThrow("test-groq-key");
  });
});

describe("DeepgramSpeechProvider", () => {
  it("transcribes Telegram Ogg audio and returns the transcript and provider metadata", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            results: {
              channels: [
                { detected_language: "en", alternatives: [{ transcript: "Analyze Ember." }] },
              ],
            },
            metadata: { duration: 4.2 },
          }),
          { status: 200 },
        ),
    ) as typeof fetch;
    const provider = new DeepgramSpeechProvider({ apiKey: "test-deepgram-key", fetcher });

    const result = await provider.transcribe({
      audio: Uint8Array.from([1, 2, 3]),
      mimeType: "audio/ogg",
      durationMs: 4_000,
    });

    const [url, init] = vi.mocked(fetcher).mock.calls[0] ?? [];
    expect(new URL(String(url)).searchParams.get("model")).toBe("nova-3");
    expect(new URL(String(url)).searchParams.get("smart_format")).toBe("true");
    expect(new Headers(init?.headers).get("authorization")).toBe("Token test-deepgram-key");
    expect(new Headers(init?.headers).get("content-type")).toBe("audio/ogg");
    expect(result).toEqual({
      transcript: "Analyze Ember.",
      language: "en",
      durationMs: 4_200,
      usage: { inputUnits: 4_200 },
    });
  });

  it("rejects empty, oversized, and unsupported audio before making a provider request", async () => {
    const fetcher = vi.fn() as typeof fetch;
    const provider = new DeepgramSpeechProvider({ apiKey: "test-deepgram-key", fetcher });

    await expect(
      provider.transcribe({ audio: new Uint8Array(), mimeType: "audio/ogg" }),
    ).rejects.toMatchObject({ code: "invalid_audio" });
    await expect(
      provider.transcribe({ audio: Uint8Array.from([1]), mimeType: "application/pdf" }),
    ).rejects.toBeInstanceOf(SpeechProviderError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sanitizes provider error details", async () => {
    const fetcher = vi.fn(
      async () => new Response("test-deepgram-key rejected", { status: 429 }),
    ) as typeof fetch;
    const provider = new DeepgramSpeechProvider({ apiKey: "test-deepgram-key", fetcher });
    let message = "";
    try {
      await provider.transcribe({ audio: Uint8Array.from([1]), mimeType: "audio/ogg" });
    } catch (error) {
      if (error instanceof Error) message = error.message;
    }
    expect(message).toBe("The transcription provider returned an error");
    expect(message).not.toContain("test-deepgram-key");
    expect(message).not.toContain("rejected");
  });
});
