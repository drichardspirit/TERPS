import { z } from "zod";

export const tokenIntentSchema = z.object({
  kind: z.enum(["research", "question", "help"]),
  query: z.string().max(100),
  question: z.string().max(500),
});

export type TokenIntent = z.infer<typeof tokenIntentSchema>;

export const researchNarrativeSchema = z.object({
  interpretation: z.string().trim().min(1).max(600),
});

export type ResearchNarrative = z.infer<typeof researchNarrativeSchema>;

export const TOKEN_INTENT_JSON_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["research", "question", "help"] },
    query: { type: "string" },
    question: { type: "string" },
  },
  required: ["kind", "query", "question"],
  additionalProperties: false,
} as const;

export const RESEARCH_NARRATIVE_JSON_SCHEMA = {
  type: "object",
  properties: { interpretation: { type: "string" } },
  required: ["interpretation"],
  additionalProperties: false,
} as const;
