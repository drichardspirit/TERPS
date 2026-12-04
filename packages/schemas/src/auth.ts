import { z } from "zod";

export const telegramLoginRequestSchema = z.object({
  initData: z.string().min(1).max(8_192),
});

export type TelegramLoginRequest = z.infer<typeof telegramLoginRequestSchema>;
