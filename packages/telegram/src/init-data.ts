import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const telegramUserSchema = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  first_name: z.string().min(1).max(256),
  last_name: z.string().max(256).optional(),
  username: z.string().max(64).optional(),
  language_code: z.string().max(35).optional(),
  is_premium: z.boolean().optional(),
});

export type TelegramUser = z.infer<typeof telegramUserSchema>;

export type VerifiedInitData = {
  authDate: Date;
  queryId?: string;
  user: TelegramUser;
  payloadHash: string;
};

export type InitDataFailure = "malformed" | "invalid-signature" | "expired" | "invalid-user";

export class InitDataError extends Error {
  constructor(readonly reason: InitDataFailure) {
    super("Telegram authentication data could not be verified");
    this.name = "InitDataError";
  }
}

export type VerifyInitDataOptions = {
  botToken: string;
  now?: Date;
  maxAgeSeconds?: number;
  maxFutureSkewSeconds?: number;
};

const defaultMaxAgeSeconds = 15 * 60;
const defaultFutureSkewSeconds = 30;
const maxInitDataLength = 8_192;

export function verifyTelegramInitData(
  initData: string,
  options: VerifyInitDataOptions,
): VerifiedInitData {
  if (
    initData.length === 0 ||
    initData.length > maxInitDataLength ||
    options.botToken.length === 0
  ) {
    throw new InitDataError("malformed");
  }

  const entries = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(initData)) {
    if (key.length === 0 || entries.has(key)) throw new InitDataError("malformed");
    entries.set(key, value);
  }

  const receivedHash = entries.get("hash");
  const authDateValue = entries.get("auth_date");
  const userValue = entries.get("user");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash) || !authDateValue || !userValue) {
    throw new InitDataError("malformed");
  }

  const dataCheckString = [...entries.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(options.botToken).digest();
  const expectedHash = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const suppliedHash = Buffer.from(receivedHash, "hex");
  if (suppliedHash.length !== expectedHash.length || !timingSafeEqual(suppliedHash, expectedHash)) {
    throw new InitDataError("invalid-signature");
  }

  const authTimestamp = Number(authDateValue);
  if (!Number.isSafeInteger(authTimestamp) || authTimestamp <= 0) {
    throw new InitDataError("malformed");
  }
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1_000);
  const ageSeconds = nowSeconds - authTimestamp;
  const maxAgeSeconds = options.maxAgeSeconds ?? defaultMaxAgeSeconds;
  const maxFutureSkewSeconds = options.maxFutureSkewSeconds ?? defaultFutureSkewSeconds;
  if (ageSeconds > maxAgeSeconds || ageSeconds < -maxFutureSkewSeconds) {
    throw new InitDataError("expired");
  }

  let userData: unknown;
  try {
    userData = JSON.parse(userValue) as unknown;
  } catch {
    throw new InitDataError("invalid-user");
  }
  const parsedUser = telegramUserSchema.safeParse(userData);
  if (!parsedUser.success) throw new InitDataError("invalid-user");

  const result: VerifiedInitData = {
    authDate: new Date(authTimestamp * 1_000),
    user: parsedUser.data,
    payloadHash: createHash("sha256").update(receivedHash.toLowerCase()).digest("hex"),
  };
  const queryId = entries.get("query_id");
  if (queryId !== undefined) result.queryId = queryId;
  return result;
}
