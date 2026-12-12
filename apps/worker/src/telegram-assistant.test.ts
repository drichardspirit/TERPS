import type { SpeechToTextProvider, SpeechTranscriptionRequest } from "@terps/domain";
import type { TokenResearchAgent as TokenResearchAgentType } from "@terps/intelligence";
import {
  MockAnalysisProvider,
  MockSpeechToTextProvider,
  TokenResearchAgent,
} from "@terps/intelligence";
import { DemoMarketDataProvider } from "@terps/market-data";
import type { TelegramReplyMarkup, TelegramUpdate } from "@terps/telegram";
import type { PendingVoiceConsent, TelegramAssistantState } from "@terps/telegram-assistant";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTelegramUpdateProcessor } from "./telegram-assistant.js";

function voiceUpdate(updateId = 1): TelegramUpdate {
  return {
    update_id: updateId,
    message: {
      message_id: 8,
      from: { id: 42, first_name: "Ada" },
      chat: { id: 42, type: "private" },
      voice: {
        file_id: "file-id",
        duration: 8,
        mime_type: "audio/ogg",
        file_size: 640,
      },
    },
  };
}

function consentUpdate(callbackData: string, updateId = 2, userId = 42): TelegramUpdate {
  return {
    update_id: updateId,
    callback_query: {
      id: `callback-${updateId}`,
      from: { id: userId, first_name: "Ada" },
      message: { message_id: 9, chat: { id: 42, type: "private" } },
      data: callbackData,
    },
  };
}

function makeDependencies() {
  const bot = {
    sendMessage: vi.fn(
      async (_chatId: number, _text: string, _replyMarkup?: TelegramReplyMarkup) => undefined,
    ),
    answerCallbackQuery: vi.fn(async (_callbackId: string, _text?: string) => undefined),
    getFile: vi.fn(async (_fileId: string) => ({ filePath: "voice/file.ogg", fileSize: 640 })),
    downloadFile: vi.fn(async (_filePath: string) => Uint8Array.from([1, 2, 3])),
  };
  const speech: SpeechToTextProvider = {
    id: "test-speech",
    healthCheck: async () => ({
      provider: "test-speech",
      status: "healthy",
      checkedAt: new Date().toISOString(),
    }),
    transcribe: vi.fn(async (_request: SpeechTranscriptionRequest) => ({
      transcript: "Analyze EMBER",
    })),
  };
  const agent = {
    answer: vi.fn(async (_text: string, _previousTokenAddress?: string) => ({
      kind: "need_token" as const,
      message: "Need a token.",
    })),
  };
  return { bot, speech, agent };
}

describe("Telegram voice consent and processing", () => {
  let now: number;

  beforeEach(() => {
    now = 100_000;
  });

  it("does not offer voice consent or create pending state without a speech provider", async () => {
    const dependencies = makeDependencies();
    const createVoiceConsent = vi.fn(async (_consent: PendingVoiceConsent) => undefined);
    const state: TelegramAssistantState = {
      createVoiceConsent,
      findVoiceConsent: vi.fn(async () => undefined),
      cancelVoiceConsent: vi.fn(async () => false),
      consumeVoiceConsent: vi.fn(async () => undefined),
      allowPaidRequest: vi.fn(async () => true),
      getPreviousToken: vi.fn(async () => undefined),
      rememberPreviousToken: vi.fn(async () => undefined),
    };
    const processor = createTelegramUpdateProcessor({
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      state,
      now: () => now,
    });

    await processor.handle(voiceUpdate());

    expect(createVoiceConsent).not.toHaveBeenCalled();
    expect(dependencies.bot.sendMessage.mock.calls[0]?.[1]).toContain(
      "Voice transcription is not configured",
    );
    expect(dependencies.bot.sendMessage.mock.calls[0]?.[2]).toBeUndefined();
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();
    expect(dependencies.bot.downloadFile).not.toHaveBeenCalled();
  });

  it("describes voice as unavailable in start and privacy responses without a provider", async () => {
    const dependencies = makeDependencies();
    const processor = createTelegramUpdateProcessor({
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
    });

    await processor.handle({
      update_id: 40,
      message: {
        message_id: 40,
        from: { id: 42, first_name: "Ada" },
        chat: { id: 42, type: "private" },
        text: "/start",
      },
    });
    await processor.handle({
      update_id: 41,
      message: {
        message_id: 41,
        from: { id: 42, first_name: "Ada" },
        chat: { id: 42, type: "private" },
        text: "/privacy",
      },
    });

    expect(dependencies.bot.sendMessage.mock.calls[0]?.[1]).toContain(
      "Voice transcription is currently unavailable",
    );
    expect(dependencies.bot.sendMessage.mock.calls[0]?.[1]).not.toContain(
      "approved voice transcripts",
    );
    expect(dependencies.bot.sendMessage.mock.calls[1]?.[1]).toContain(
      "TERPS does not download or transcribe voice messages",
    );
  });

  it("cancels stale consent without consuming or downloading when speech is unavailable", async () => {
    const dependencies = makeDependencies();
    const consent: PendingVoiceConsent = {
      id: "stale-consent",
      sourceUpdateId: 1,
      chatId: 42,
      userId: 42,
      fileId: "file-id",
      mimeType: "audio/ogg",
      durationMs: 8_000,
      fileSize: 640,
      expiresAt: now + 60_000,
    };
    const cancelVoiceConsent = vi.fn(async () => true);
    const consumeVoiceConsent = vi.fn(async () => consent);
    const state: TelegramAssistantState = {
      createVoiceConsent: vi.fn(async () => undefined),
      findVoiceConsent: vi.fn(async () => consent),
      cancelVoiceConsent,
      consumeVoiceConsent,
      allowPaidRequest: vi.fn(async () => true),
      getPreviousToken: vi.fn(async () => undefined),
      rememberPreviousToken: vi.fn(async () => undefined),
    };
    const processor = createTelegramUpdateProcessor({
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      state,
      now: () => now,
    });

    await processor.handle(consentUpdate("voice_consent:stale-consent"));

    expect(cancelVoiceConsent).toHaveBeenCalledOnce();
    expect(consumeVoiceConsent).not.toHaveBeenCalled();
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();
    expect(dependencies.bot.downloadFile).not.toHaveBeenCalled();
    expect(dependencies.bot.sendMessage.mock.calls[0]?.[1]).toContain(
      "Voice transcription is not configured",
    );
  });

  it("does not fetch or transcribe voice until the sender confirms that message", async () => {
    const dependencies = makeDependencies();
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      now: () => now,
      createConsentId: () => "consent-id",
    });

    await processor.handle(voiceUpdate());
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();
    expect(dependencies.bot.downloadFile).not.toHaveBeenCalled();
    expect(dependencies.speech.transcribe).not.toHaveBeenCalled();
    expect(dependencies.bot.sendMessage.mock.calls[0]?.[1]).toContain(
      "This approval is for this message only",
    );

    const replyMarkup = dependencies.bot.sendMessage.mock.calls[0]?.[2];
    const button = replyMarkup?.inline_keyboard[0]?.[0];
    if (!button || !("callback_data" in button))
      throw new Error("Expected consent callback button");
    await processor.handle(consentUpdate(button.callback_data));

    expect(dependencies.bot.getFile).toHaveBeenCalledOnce();
    expect(dependencies.bot.downloadFile).toHaveBeenCalledOnce();
    expect(dependencies.speech.transcribe).toHaveBeenCalledOnce();
    expect(dependencies.agent.answer).toHaveBeenCalledWith("Analyze EMBER", undefined);
  });

  it("rejects another user's consent click and consumes a valid callback only once", async () => {
    const dependencies = makeDependencies();
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      now: () => now,
      createConsentId: () => "consent-id",
    });
    await processor.handle(voiceUpdate());
    const markup = dependencies.bot.sendMessage.mock.calls[0]?.[2];
    const button = markup?.inline_keyboard[0]?.[0];
    if (!button || !("callback_data" in button))
      throw new Error("Expected consent callback button");

    await processor.handle(consentUpdate(button.callback_data, 2, 99));
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();
    await processor.handle(consentUpdate(button.callback_data, 3));
    await processor.handle(consentUpdate(button.callback_data, 3));
    expect(dependencies.bot.getFile).toHaveBeenCalledOnce();
    expect(dependencies.speech.transcribe).toHaveBeenCalledOnce();
  });

  it("honors cancellation, consent expiry, and duration limits without downloading audio", async () => {
    const dependencies = makeDependencies();
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      now: () => now,
      createConsentId: () => "consent-id",
    });
    await processor.handle(voiceUpdate());
    await processor.handle(consentUpdate("voice_cancel:consent-id"));
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();

    await processor.handle(voiceUpdate(4));
    now += 5 * 60_000 + 1;
    await processor.handle(consentUpdate("voice_consent:consent-id", 5));
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();

    const longVoice = voiceUpdate(6);
    if (!longVoice.message?.voice) throw new Error("Expected voice test message");
    await processor.handle({
      ...longVoice,
      message: { ...longVoice.message, voice: { ...longVoice.message.voice, duration: 121 } },
    });
    expect(dependencies.bot.sendMessage.mock.calls.at(-1)?.[1]).toContain("two minutes or shorter");
    expect(dependencies.speech.transcribe).not.toHaveBeenCalled();
  });

  it("limits text analysis requests per private chat", async () => {
    const dependencies = makeDependencies();
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      now: () => now,
    });

    for (let updateId = 1; updateId <= 11; updateId += 1) {
      await processor.handle({
        update_id: updateId,
        message: {
          message_id: updateId,
          from: { id: 42, first_name: "Ada" },
          chat: { id: 42, type: "private" },
          text: "Analyze EMBER",
        },
      });
    }

    expect(dependencies.agent.answer).toHaveBeenCalledTimes(10);
    expect(dependencies.bot.sendMessage).toHaveBeenCalledTimes(11);
    expect(dependencies.bot.sendMessage.mock.calls.at(-1)?.[1]).toContain("rate-limited");
  });

  it("keeps voice transcription limits independent from text analysis limits", async () => {
    const dependencies = makeDependencies();
    let consentNumber = 0;
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      now: () => now,
      createConsentId: () => `consent-${++consentNumber}`,
    });

    for (let updateId = 1; updateId <= 10; updateId += 1) {
      await processor.handle({
        update_id: updateId,
        message: {
          message_id: updateId,
          from: { id: 42, first_name: "Ada" },
          chat: { id: 42, type: "private" },
          text: "Analyze EMBER",
        },
      });
    }

    await processor.handle(voiceUpdate(11));
    const markup = dependencies.bot.sendMessage.mock.calls.at(-1)?.[2];
    const button = markup?.inline_keyboard[0]?.[0];
    if (!button || !("callback_data" in button))
      throw new Error("Expected consent callback button");
    await processor.handle(consentUpdate(button.callback_data, 12));

    expect(dependencies.agent.answer).toHaveBeenCalledTimes(11);
    expect(dependencies.speech.transcribe).toHaveBeenCalledOnce();
  });

  it("keeps the fixed local speech mock visibly separate from real transcription", async () => {
    const dependencies = makeDependencies();
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      speech: new MockSpeechToTextProvider(),
      now: () => now,
      createConsentId: () => "consent-id",
    });

    await processor.handle(voiceUpdate());
    expect(dependencies.bot.sendMessage.mock.calls[0]?.[1]).toContain(
      "This is not real voice transcription",
    );
    const markup = dependencies.bot.sendMessage.mock.calls[0]?.[2];
    const button = markup?.inline_keyboard[0]?.[0];
    if (!button || !("callback_data" in button))
      throw new Error("Expected demo transcription callback");
    expect(button.text).toBe("Use demo transcript");

    await processor.handle(consentUpdate(button.callback_data));
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();
    expect(dependencies.bot.downloadFile).not.toHaveBeenCalled();
    expect(dependencies.bot.sendMessage.mock.calls[1]?.[1]).toContain(
      "MOCK TRANSCRIPT (not real speech): Analyze EMBER",
    );
  });

  it("returns clearly labeled demo evidence and a canonical Mini App research link", async () => {
    const dependencies = makeDependencies();
    const agent = new TokenResearchAgent({
      marketData: new DemoMarketDataProvider(),
      analysis: new MockAnalysisProvider(),
    });
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent,
      miniAppUrl: "https://terps.example/",
      now: () => now,
    });

    await processor.handle({
      update_id: 99,
      message: {
        message_id: 18,
        from: { id: 42, first_name: "Ada" },
        chat: { id: 42, type: "private" },
        text: "Analyze EMBER",
      },
    });

    const [chatId, text, markup] = dependencies.bot.sendMessage.mock.calls[0] ?? [];
    expect(chatId).toBe(42);
    expect(text).toContain("DEMO FIXTURE · ILLUSTRATIVE");
    expect(text).toMatch(/Risk score: \d{1,3}\/100 · \w+ · deterministic 1\.0\.0/);
    const button = markup?.inline_keyboard[0]?.[0];
    if (!button || !("web_app" in button)) throw new Error("Expected Mini App research button");
    const deepLink = new URL(button.web_app.url);
    expect(deepLink.origin).toBe("https://terps.example");
    expect(deepLink.searchParams.get("research")).toBe("DEMO-MINT-EMBER-001");
  });

  it("atomically consumes durable voice consent before any Telegram file call", async () => {
    const dependencies = makeDependencies();
    const consents = new Map<string, PendingVoiceConsent>();
    let consumed = 0;
    const state: TelegramAssistantState = {
      async createVoiceConsent(consent) {
        consents.set(consent.id, consent);
      },
      async findVoiceConsent(id) {
        return consents.get(id);
      },
      async cancelVoiceConsent(id, chatId, userId, timestamp) {
        const consent = consents.get(id);
        if (
          !consent ||
          consent.chatId !== chatId ||
          consent.userId !== userId ||
          consent.expiresAt <= timestamp
        ) {
          return false;
        }
        consents.delete(id);
        return true;
      },
      async consumeVoiceConsent(id, chatId, userId, timestamp) {
        const consent = consents.get(id);
        if (
          !consent ||
          consent.chatId !== chatId ||
          consent.userId !== userId ||
          consent.expiresAt <= timestamp
        ) {
          return undefined;
        }
        consents.delete(id);
        consumed += 1;
        return consent;
      },
      async allowPaidRequest() {
        return true;
      },
      async getPreviousToken() {
        return undefined;
      },
      async rememberPreviousToken() {},
    };
    dependencies.bot.getFile.mockImplementation(async () => {
      expect(consumed).toBe(1);
      return { filePath: "voice/file.ogg", fileSize: 640 };
    });
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      state,
      now: () => now,
      createConsentId: () => "durable-consent",
    });

    await processor.handle(voiceUpdate(20));
    const markup = dependencies.bot.sendMessage.mock.calls[0]?.[2];
    const button = markup?.inline_keyboard[0]?.[0];
    if (!button || !("callback_data" in button)) throw new Error("Expected consent callback");

    await Promise.all([
      processor.handle(consentUpdate(button.callback_data, 21)),
      processor.handle(consentUpdate(button.callback_data, 22)),
    ]);

    expect(consumed).toBe(1);
    expect(dependencies.bot.getFile).toHaveBeenCalledOnce();
    expect(dependencies.bot.downloadFile).toHaveBeenCalledOnce();
    expect(dependencies.speech.transcribe).toHaveBeenCalledOnce();
  });

  it("does not consume or download a durably expired consent", async () => {
    const dependencies = makeDependencies();
    const expired: PendingVoiceConsent = {
      id: "expired-consent",
      sourceUpdateId: 30,
      chatId: 42,
      userId: 42,
      fileId: "file-id",
      mimeType: "audio/ogg",
      durationMs: 8_000,
      fileSize: 640,
      expiresAt: now - 1,
    };
    const consumeVoiceConsent = vi.fn(async () => expired);
    const state: TelegramAssistantState = {
      createVoiceConsent: vi.fn(async () => undefined),
      findVoiceConsent: vi.fn(async () => expired),
      cancelVoiceConsent: vi.fn(async () => false),
      consumeVoiceConsent,
      allowPaidRequest: vi.fn(async () => true),
      getPreviousToken: vi.fn(async () => undefined),
      rememberPreviousToken: vi.fn(async () => undefined),
    };
    const processor = createTelegramUpdateProcessor({
      ...dependencies,
      bot: dependencies.bot,
      agent: dependencies.agent as Pick<TokenResearchAgentType, "answer">,
      state,
      now: () => now,
    });

    await processor.handle(consentUpdate("voice_consent:expired-consent", 31));

    expect(consumeVoiceConsent).not.toHaveBeenCalled();
    expect(dependencies.bot.getFile).not.toHaveBeenCalled();
    expect(dependencies.speech.transcribe).not.toHaveBeenCalled();
  });
});
