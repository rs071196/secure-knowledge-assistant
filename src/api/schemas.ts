import { z } from "zod";

export const askBodySchema = z
  .object({
    question: z.string().trim().min(1).max(4_000),
  })
  .strict();

export type AskBody = z.infer<typeof askBodySchema>;