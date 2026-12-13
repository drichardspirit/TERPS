import { randomBytes } from "node:crypto";
import type { SpeechToTextProvider } from "@terps/domain";
import {
  AnalysisProviderError,
  SpeechProviderError,
  type TokenResearchAgent,
} from "@terps/intelligence";
import {
  type TelegramBotApiClient,
  TelegramBotApiError,
  type TelegramInlineButton,
  type TelegramReplyMarkup,
  type TelegramUpdate,
} from "@terps/telegram";

const MAX_VOICE_BYTES = 20 * 1024 * 1024;
const MAX_VOICE_DURATION_MS = 120_000;
const VOICE_CONSENT_TTL_MS = 5 * 60_000;
const PREVIOUS_TOKEN_TTL_MS = 30 * 60_000;
const UPDATE_DEDUPE_TTL_MS = 10 * 60_000;
const UPDATE_DEDUPE_CAPACITY = 10_000;
const CONSENT_CAPACITY = 500;
const PREVIOUS_TOKEN_CAPACITY = 1_000;
const OUTPUT_LIMIT = 3_500;
const RATE_WINDOW_MS = 60_000;
const TEXT_REQUEST_LIMIT_PER_MINUTE = 10;
const VOICE_REQUEST_LIMIT_PER_MINUTE = 3;

export type PendingVoiceConsent = {
  readonly id: string;
  readonly sourceUpdateId: number;
  readonly chatId: number;
  readonly userId: number;
  readonly fileId: string;
  readonly mimeType: string;
  readonly durationMs: number;
  readonly fileSize: number | undefined;
  readonly expiresAt: number;
};

type PreviousToken = { readonly address: string; readonly expiresAt: number };
type RequestWindow = { readonly text: number[]; readonly voice: number[] };

export type TelegramAssistantState = {
  createVoiceConsent(consent: PendingVoiceConsent): Promise<void>;
  findVoiceConsent(id: string): Promise<PendingVoiceConsent | undefined>;
  cancelVoiceConsent(id: string, chatId: number, userId: number, now: number): Promise<boolean>;
  consumeVoiceConsent(
    id: string,
    chatId: number,
    userId: number,
    now: number,
  ): Promise<PendingVoiceConsent | undefined>;
  allowPaidRequest(
    chatId: number,
    kind: "text" | "voice",
    limit: number,
    updateId: number,
    now: number,
  ): Promise<boolean>;
  getPreviousToken(chatId: number, now: number): Promise<string | undefined>;
  rememberPreviousToken(chatId: number, address: string, expiresAt: number): Promise<void>;
};

export type TelegramAssistantOptions = {
  readonly bot: Pick<
    TelegramBotApiClient,
    "sendMessage" | "answerCallbackQuery" | "getFile" | "downloadFile"
  >;
  readonly agent: Pick<TokenResearchAgent, "answer">;
  readonly speech?: SpeechToTextProvider;
  readonly aiEnabled?: boolean;
  readonly miniAppUrl?: string;
  readonly now?: () => number;
  readonly createConsentId?: () => string;
  readonly state?: TelegramAssistantState;
};

export type TelegramUpdateProcessor = {
  handle(update: TelegramUpdate): Promise<void>;
};

function truncate(value: string, maximum = OUTPUT_LIMIT): string {
  if (value.length <= maximum) return value;
  return `${Array.from(value)
    .slice(0, maximum - 1)
    .join("")}…`;
}

function oneLine(value: string, maximum = 120): string {
  const cleaned = Array.from(value, (character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 32 || codePoint === 127 ? " " : character;
  })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return truncate(cleaned, maximum);
}

function money(value: number | null): string {
  if (value === null) return "Unavailable";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value < 0.01 ? 8 : 2,
  }).format(value);
}

function percent(value: number | null): string {
  return value === null ? "Unavailable" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function researchMarkup(
  miniAppUrl: string | undefined,
  address: string,
): TelegramReplyMarkup | undefined {
  if (
    !miniAppUrl ||
    (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) && !/^DEMO-MINT-[A-Z0-9-]+$/i.test(address))
  ) {
    return undefined;
  }
  const url = new URL(miniAppUrl);
  url.searchParams.set("research", address);
  const button: TelegramInlineButton = {
    text: "Open TERPS research",
    web_app: { url: url.toString() },
  };
  return { inline_keyboard: [[button]] };
}

function formatResearch(
  result: Extract<Awaited<ReturnType<TokenResearchAgent["answer"]>>, { kind: "research" }>,
): string {
  const token = result.token;
  const source =
    token.source === "demo-fixture" ? "DEMO FIXTURE · ILLUSTRATIVE" : "Powered by CoinGecko API";
  const riskLines = result.risk.factors.map((factor) => {
    const score = factor.score === null ? "Unavailable" : `${factor.score}/100`;
    return `• ${factor.label}: ${score}`;
  });
  return truncate(
    [
      `TERPS TOKEN RESEARCH · ${source}`,
      `${oneLine(token.token.name)} (${oneLine(token.token.symbol, 32)})`,
      `Mint: ${oneLine(token.token.address, 64)}`,
      `Market data retrieved: ${new Date(token.retrievedAt).toISOString()}`,
      `Price: ${money(token.market.priceUsd)}`,
      `24h move: ${percent(token.market.priceChange24hPct)}`,
      `24h volume: ${money(token.market.volume24hUsd)}`,
      `Liquidity: ${money(token.market.liquidityUsd)}`,
      `Risk score: ${result.risk.score}/100 · ${result.risk.band.toUpperCase()} · deterministic ${result.risk.algorithmVersion}`,
      `Evidence coverage: ${result.risk.coveragePercent}% · uncertainty adjustment: +${result.risk.uncertaintyPenaltyPoints} points`,
      "Risk factors:",
      ...riskLines,
      result.analysisMode === "disabled"
        ? "AI interpretation: DISABLED · temporary keyless research mode"
        : "AI interpretation:",
      result.interpretation,
      result.analysisMode === "disabled"
        ? "No AI provider was called. Market figures are provider-sourced; the risk score is deterministic. This is research, not financial advice."
        : "Verified market figures and deterministic risk are separate from AI interpretation. Risk information is not financial advice.",
    ].join("\n"),
  );
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof AnalysisProviderError) {
    return "TERPS analysis is temporarily unavailable. Please try again shortly.";
  }
  return "TERPS could not complete that research request. Please try again shortly.";
}

export function createTelegramUpdateProcessor(
  options: TelegramAssistantOptions,
): TelegramUpdateProcessor {
  const now = options.now ?? Date.now;
  const createConsentId = options.createConsentId ?? (() => randomBytes(18).toString("base64url"));
  const pendingConsents = new Map<string, PendingVoiceConsent>();
  const previousTokens = new Map<number, PreviousToken>();
  const processedUpdates = new Map<number, number>();
  const requestWindows = new Map<number, RequestWindow>();

  function prune(): void {
    const timestamp = now();
    for (const [id, consent] of pendingConsents) {
      if (consent.expiresAt <= timestamp) pendingConsents.delete(id);
    }
    for (const [chatId, previous] of previousTokens) {
      if (previous.expiresAt <= timestamp) previousTokens.delete(chatId);
    }
    for (const [updateId, processedAt] of processedUpdates) {
      if (processedAt + UPDATE_DEDUPE_TTL_MS <= timestamp) processedUpdates.delete(updateId);
    }
    for (const [chatId, window] of requestWindows) {
      const recentText = window.text.filter((date) => date + RATE_WINDOW_MS > timestamp);
      const recentVoice = window.voice.filter((date) => date + RATE_WINDOW_MS > timestamp);
      if (recentText.length || recentVoice.length) {
        requestWindows.set(chatId, { text: recentText, voice: recentVoice });
      } else requestWindows.delete(chatId);
    }
    while (previousTokens.size > PREVIOUS_TOKEN_CAPACITY) {
      const oldest = previousTokens.keys().next().value;
      if (oldest === undefined) break;
      previousTokens.delete(oldest);
    }
    while (requestWindows.size > 1_000) {
      const oldest = requestWindows.keys().next().value;
      if (oldest === undefined) break;
      requestWindows.delete(oldest);
    }
    while (processedUpdates.size >= UPDATE_DEDUPE_CAPACITY) {
      const oldest = processedUpdates.keys().next().value as number | undefined;
      if (oldest === undefined) break;
      processedUpdates.delete(oldest);
    }
    while (pendingConsents.size >= CONSENT_CAPACITY) {
      const oldest = pendingConsents.keys().next().value;
      if (oldest === undefined) break;
      pendingConsents.delete(oldest);
    }
  }

  function wasProcessed(updateId: number): boolean {
    prune();
    if (processedUpdates.has(updateId)) return true;
    processedUpdates.set(updateId, now());
    return false;
  }

  async function allowPaidRequest(
    chatId: number,
    kind: "text" | "voice",
    limit: number,
    updateId: number,
  ): Promise<boolean> {
    if (options.state) {
      return options.state.allowPaidRequest(chatId, kind, limit, updateId, now());
    }
    prune();
    const window = requestWindows.get(chatId) ?? { text: [], voice: [] };
    const recent = window[kind];
    if (recent.length >= limit) return false;
    recent.push(now());
    requestWindows.set(chatId, window);
    return true;
  }

  async function rememberPreviousToken(chatId: number, address: string): Promise<void> {
    if (options.state) {
      await options.state.rememberPreviousToken(chatId, address, now() + PREVIOUS_TOKEN_TTL_MS);
      return;
    }
    if (!previousTokens.has(chatId) && previousTokens.size >= PREVIOUS_TOKEN_CAPACITY) {
      const oldest = previousTokens.keys().next().value;
      if (oldest !== undefined) previousTokens.delete(oldest);
    }
    previousTokens.set(chatId, {
      address,
      expiresAt: now() + PREVIOUS_TOKEN_TTL_MS,
    });
  }

  async function answerText(chatId: number, text: string): Promise<void> {
    await options.bot.sendMessage(chatId, truncate(text));
  }

  async function handleText(
    chatId: number,
    text: string,
    updateId: number,
    rateLimit = true,
  ): Promise<void> {
    const command = text.trim().split(/\s+/, 1)[0]?.toLowerCase();
    if (command === "/start" || command === "/help") {
      const voiceAvailability =
        options.speech?.id === "mock-speech"
          ? "The development voice demo uses a fixed sample transcript and never downloads audio; it is not real transcription."
          : options.speech
            ? "Voice transcription is available only after you approve that individual message."
            : "Voice transcription is currently unavailable, and TERPS will not download voice messages.";
      await answerText(
        chatId,
        "Welcome to TERPS. Send a Solana mint, token name, or ticker with a research question. " +
          (options.aiEnabled === false
            ? "Temporary keyless mode uses rule-based token lookup, CoinGecko market data, and deterministic risk; no AI explanation is generated. "
            : "Text research uses the configured analysis and market-data providers. ") +
          voiceAvailability +
          " TERPS returns research and deterministic risk; it does not trade. Send /privacy for details.",
      );
      return;
    }
    if (command === "/privacy") {
      const voicePrivacy =
        options.speech?.id === "mock-speech"
          ? "The development speech mock uses a fixed transcript and never downloads voice audio. The transcript may be processed by configured research providers; this is not real transcription."
          : options.speech
            ? "Voice is never downloaded or sent for transcription until you approve that individual message. Approval is atomically consumed before Telegram file lookup; the file ID is then cleared from TERPS storage. TERPS does not persist audio or transcripts."
            : "Voice transcription is unavailable in this configuration. TERPS does not download or transcribe voice messages.";
      const researchPrivacy =
        options.aiEnabled === false
          ? "In temporary keyless mode, TERPS parses text locally and sends only the selected token query to CoinGecko for market data; it does not send text or transcripts to an AI provider."
          : "Text and approved transcripts may be processed by the configured AI and market-data providers.";
      await answerText(
        chatId,
        "Privacy: " +
          researchPrivacy +
          " For the Vercel bot, Telegram update text is temporarily held in Supabase while the webhook job is claimed, then cleared. Vercel voice consent expires after five minutes and cannot authorize a later download; expired consent metadata and file IDs are removed during a later webhook or scheduled cleanup, not necessarily at expiry. The local worker keeps consent in process memory and prunes expired consent on the next update or restart. " +
          voicePrivacy +
          " Telegram retains the original voice message in your chat according to your settings, and provider data handling follows each provider's terms and account controls. The local worker keeps research context in memory; the Vercel bot keeps only the canonical token address in Supabase for up to 30 minutes.",
      );
      return;
    }

    if (
      rateLimit &&
      !(await allowPaidRequest(chatId, "text", TEXT_REQUEST_LIMIT_PER_MINUTE, updateId))
    ) {
      await answerText(
        chatId,
        "TERPS research is rate-limited to protect provider availability. Try again in a minute.",
      );
      return;
    }

    try {
      const previousAddress = options.state
        ? await options.state.getPreviousToken(chatId, now())
        : previousTokens.get(chatId)?.address;
      const previousExpiresAt = previousTokens.get(chatId)?.expiresAt;
      const result = await options.agent.answer(
        text,
        options.state
          ? previousAddress
          : previousExpiresAt !== undefined && previousExpiresAt > now()
            ? previousAddress
            : undefined,
      );
      if (result.kind === "research") {
        await rememberPreviousToken(chatId, result.token.token.address);
        await options.bot.sendMessage(
          chatId,
          formatResearch(result),
          researchMarkup(options.miniAppUrl, result.token.token.address),
        );
        return;
      }
      await answerText(chatId, result.message);
    } catch (error) {
      await answerText(chatId, safeErrorMessage(error));
    }
  }

  async function handleVoice(
    message: NonNullable<TelegramUpdate["message"]>,
    updateId: number,
  ): Promise<void> {
    if (!message.from || !message.voice) return;
    if (!options.speech) {
      await answerText(message.chat.id, "Voice transcription is not configured on this TERPS bot.");
      return;
    }
    const voice = message.voice;
    const durationMs = voice.duration * 1_000;
    if (durationMs > MAX_VOICE_DURATION_MS) {
      await answerText(
        message.chat.id,
        "For this demo, voice notes must be two minutes or shorter.",
      );
      return;
    }
    if (voice.file_size !== undefined && voice.file_size > MAX_VOICE_BYTES) {
      await answerText(
        message.chat.id,
        "This voice note is larger than the supported 20 MB download limit.",
      );
      return;
    }

    const id = createConsentId();
    const consent: PendingVoiceConsent = {
      id,
      sourceUpdateId: updateId,
      chatId: message.chat.id,
      userId: message.from.id,
      fileId: voice.file_id,
      mimeType: voice.mime_type ?? "audio/ogg",
      durationMs,
      fileSize: voice.file_size,
      expiresAt: now() + VOICE_CONSENT_TTL_MS,
    };
    if (options.state) await options.state.createVoiceConsent(consent);
    else pendingConsents.set(id, consent);
    const mockSpeech = options.speech.id === "mock-speech";
    const replyMarkup: TelegramReplyMarkup = {
      inline_keyboard: [
        [
          {
            text: mockSpeech ? "Use demo transcript" : "Send to Deepgram",
            callback_data: `voice_consent:${id}`,
          },
          { text: "Cancel", callback_data: `voice_cancel:${id}` },
        ],
      ],
    };
    await options.bot.sendMessage(
      message.chat.id,
      mockSpeech
        ? "Development mock only: TERPS will ignore this voice note and use the fixed sample transcript “Analyze EMBER”. No audio is sent to an external provider. The fixed transcript may be processed by your configured research providers. This is not real voice transcription."
        : "Transcribe this voice note? If approved, TERPS downloads it temporarily into process memory and sends it to Deepgram. Consent expires after five minutes and cannot authorize a later download. On Vercel, if consent expires while pending, its metadata and Telegram file ID remain in Supabase until a later webhook or scheduled cleanup removes them; deletion is not necessarily immediate at expiry. The local worker keeps pending consent in process memory and prunes it on the next update or restart. Cancelling clears the stored file ID, and approval clears it atomically before download. The resulting transcript is processed in memory and is not stored by TERPS. Telegram retains the original message in your chat according to your settings; provider data handling terms apply. This approval is for this message only.",
      replyMarkup,
    );
  }

  async function handleVoiceConsent(update: TelegramUpdate): Promise<void> {
    const callback = update.callback_query;
    const chat = callback?.message?.chat;
    if (!callback || !chat || chat.type !== "private" || !callback.data) return;
    const separator = callback.data.indexOf(":");
    const action = callback.data.slice(0, separator);
    const id = callback.data.slice(separator + 1);
    const consent = options.state
      ? await options.state.findVoiceConsent(id)
      : pendingConsents.get(id);
    if (!consent || consent.expiresAt <= now()) {
      pendingConsents.delete(id);
      await options.bot.answerCallbackQuery(
        callback.id,
        "This consent request expired. Send the voice note again.",
      );
      return;
    }
    if (consent.chatId !== chat.id || consent.userId !== callback.from.id) {
      await options.bot.answerCallbackQuery(callback.id, "This request belongs to another user.");
      return;
    }
    if (action === "voice_cancel") {
      let cancelled: boolean;
      if (options.state) {
        cancelled = await options.state.cancelVoiceConsent(id, chat.id, callback.from.id, now());
      } else {
        pendingConsents.delete(id);
        cancelled = true;
      }
      if (!cancelled) {
        await options.bot.answerCallbackQuery(
          callback.id,
          "This consent request expired. Send the voice note again.",
        );
        return;
      }
      await options.bot.answerCallbackQuery(callback.id, "Cancelled");
      await answerText(chat.id, "Voice transcription cancelled. No audio was downloaded or sent.");
      return;
    }
    if (action !== "voice_consent") return;
    if (!options.speech) {
      const cancelled = options.state
        ? await options.state.cancelVoiceConsent(id, chat.id, callback.from.id, now())
        : pendingConsents.delete(id);
      if (!cancelled) {
        await options.bot.answerCallbackQuery(
          callback.id,
          "This consent request was already used or expired.",
        );
        return;
      }
      await options.bot.answerCallbackQuery(callback.id, "Voice transcription is unavailable.");
      await answerText(chat.id, "Voice transcription is not configured on this TERPS bot.");
      return;
    }

    // Durably consume consent before external calls so parallel callbacks cannot repeat transcription.
    const consumed = options.state
      ? await options.state.consumeVoiceConsent(id, chat.id, callback.from.id, now())
      : consent;
    if (!consumed) {
      await options.bot.answerCallbackQuery(
        callback.id,
        "This consent request was already used. Send the voice note again if needed.",
      );
      return;
    }
    pendingConsents.delete(id);
    await options.bot.answerCallbackQuery(callback.id, "Transcribing voice note");
    if (
      !(await allowPaidRequest(chat.id, "voice", VOICE_REQUEST_LIMIT_PER_MINUTE, update.update_id))
    ) {
      await answerText(
        chat.id,
        "Voice transcription is rate-limited to protect provider availability. Try again in a minute.",
      );
      return;
    }
    try {
      let transcript: string;
      if (options.speech?.id === "mock-speech") {
        const result = await options.speech?.transcribe({
          audio: new Uint8Array(),
          mimeType: consent.mimeType,
          durationMs: consent.durationMs,
        });
        if (!result?.transcript.trim())
          throw new SpeechProviderError("invalid_response", "No transcript");
        transcript = result.transcript.trim();
      } else {
        const file = await options.bot.getFile(consumed.fileId);
        if (file.fileSize !== undefined && file.fileSize > MAX_VOICE_BYTES) {
          throw new TelegramBotApiError(
            "file_too_large",
            "Voice message exceeds Telegram's download limit",
          );
        }
        let audio: Uint8Array | null = await options.bot.downloadFile(file.filePath);
        try {
          const result = await options.speech?.transcribe({
            audio,
            mimeType: consumed.mimeType,
            durationMs: consumed.durationMs,
          });
          if (!result?.transcript.trim())
            throw new SpeechProviderError("invalid_response", "No transcript");
          transcript = result.transcript.trim();
        } finally {
          audio?.fill(0);
          audio = null;
        }
      }
      const transcriptLabel =
        options.speech?.id === "mock-speech"
          ? "MOCK TRANSCRIPT (not real speech)"
          : "Voice transcript";
      await options.bot.sendMessage(chat.id, `${transcriptLabel}: ${truncate(transcript, 900)}`);
      await handleText(chat.id, transcript, update.update_id, false);
    } catch (error) {
      const message =
        error instanceof SpeechProviderError || error instanceof TelegramBotApiError
          ? "Voice transcription failed. Your audio was not saved by TERPS; please try again or send text instead."
          : safeErrorMessage(error);
      await answerText(chat.id, message);
    }
  }

  return {
    async handle(update): Promise<void> {
      if (wasProcessed(update.update_id)) return;
      if (
        update.callback_query?.data?.startsWith("voice_consent:") ||
        update.callback_query?.data?.startsWith("voice_cancel:")
      ) {
        await handleVoiceConsent(update);
        return;
      }
      const message = update.message;
      if (message?.chat.type !== "private") return;
      if (message.voice) {
        await handleVoice(message, update.update_id);
        return;
      }
      if (message.text) await handleText(message.chat.id, message.text, update.update_id);
    },
  };
}
