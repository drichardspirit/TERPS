import { z } from "zod";

const optionalUrl = z.url().optional();

export const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  WORKER_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  DATABASE_URL: optionalUrl,
  LOCAL_AUTH_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  TELEGRAM_BOT_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  TELEGRAM_WEBHOOK_SECRET: z
    .string()
    .min(32)
    .max(256)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  TERPS_MINI_APP_URL: optionalUrl,
  COINGECKO_API_KEY: z.string().min(1).optional(),
  COINGECKO_API_PLAN: z.enum(["demo", "pro"]).default("demo"),
  MARKET_DATA_PROVIDER: z.enum(["coingecko", "demo-fixture"]).default("coingecko"),
  SOLANA_RPC_URL: optionalUrl,
  AI_PROVIDER: z.enum(["openai", "mock"]).default("openai"),
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_MODEL: z.string().min(1).default("gpt-4o-mini"),
  SPEECH_PROVIDER: z.enum(["deepgram", "mock"]).default("deepgram"),
  DEEPGRAM_API_KEY: z.string().min(1).optional(),
  DEEPGRAM_MODEL: z.string().min(1).default("nova-3"),
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(input: NodeJS.ProcessEnv): Environment {
  const parsed = environmentSchema.safeParse(input);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(
      ", ",
    );
    throw new Error(`Invalid environment configuration${fields.length > 0 ? `: ${fields}` : ""}`);
  }

  return parsed.data;
}
