import { z } from "zod";

const optionalUrl = z.url().optional();

export const environmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    WORKER_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
    DATABASE_URL: optionalUrl,
    DATABASE_CA_CERT_PATH: z.string().trim().min(1).optional(),
    DATABASE_CA_CERT_BASE64: z
      .string()
      .trim()
      .min(1)
      .max(64_000)
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
      .optional(),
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
    AI_PROVIDER: z.enum(["none", "openai", "groq", "mock"]).default("none"),
    OPENAI_API_KEY: z.string().min(1).optional(),
    OPENAI_MODEL: z.string().min(1).default("gpt-4o-mini"),
    GROQ_API_KEY: z.string().min(1).optional(),
    GROQ_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
    SPEECH_PROVIDER: z.enum(["deepgram", "mock"]).default("deepgram"),
    DEEPGRAM_API_KEY: z.string().min(1).optional(),
    DEEPGRAM_MODEL: z.string().min(1).default("nova-3"),
  })
  .superRefine((environment, context) => {
    if (environment.DATABASE_CA_CERT_PATH && environment.DATABASE_CA_CERT_BASE64) {
      context.addIssue({
        code: "custom",
        path: ["DATABASE_CA_CERT_BASE64"],
        message: "Configure only one database CA certificate source",
      });
    }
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
