import { z } from "zod";

const optionalUrl = z.url().optional();

export const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: optionalUrl,
  LOCAL_AUTH_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  COINGECKO_API_KEY: z.string().min(1).optional(),
  COINGECKO_API_PLAN: z.enum(["demo", "pro"]).default("demo"),
  SOLANA_RPC_URL: optionalUrl,
  AI_PROVIDER: z.string().min(1).optional(),
  SPEECH_PROVIDER: z.string().min(1).optional(),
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
