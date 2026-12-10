import { z } from "zod";

const telegramUserSchema = z.object({
  id: z.number().int().safe().positive(),
  first_name: z.string().min(1).max(256),
});

const telegramChatSchema = z.object({
  id: z.number().int().safe(),
  type: z.string().min(1),
});

const telegramVoiceSchema = z.object({
  file_id: z.string().min(1).max(512),
  duration: z.number().int().positive().max(3_600),
  mime_type: z.string().max(100).optional(),
  file_size: z.number().int().positive().safe().optional(),
});

const telegramMessageSchema = z.object({
  message_id: z.number().int().safe().nonnegative(),
  from: telegramUserSchema.optional(),
  chat: telegramChatSchema,
  text: z.string().max(4_096).optional(),
  voice: telegramVoiceSchema.optional(),
});

const telegramCallbackSchema = z.object({
  id: z.string().min(1).max(256),
  from: telegramUserSchema,
  message: z
    .object({
      message_id: z.number().int().safe().nonnegative(),
      chat: telegramChatSchema,
    })
    .optional(),
  data: z.string().max(64).optional(),
});

export const telegramUpdateSchema = z
  .object({
    update_id: z.number().int().safe().nonnegative(),
    message: telegramMessageSchema.optional(),
    callback_query: telegramCallbackSchema.optional(),
  })
  .refine((update) => update.message !== undefined || update.callback_query !== undefined);

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;
