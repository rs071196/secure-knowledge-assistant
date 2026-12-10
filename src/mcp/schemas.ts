import { z } from "zod";

export const searchKnowledgeInputSchema = z
  .object({
    query: z.string().trim().min(1).max(4_000),
  })
  .strict();

export const getDocumentSectionInputSchema = z
  .object({
    doc_id: z.string().trim().min(1).max(256),
    section_id: z.string().trim().min(1).max(256),
  })
  .strict();

export const listSourcesInputSchema = z.object({}).strict();

export function rejectUnauthorizedIdentityFields(
  raw: unknown,
): { ok: true } | { ok: false } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: true };
  }
  if ("team" in raw || "role" in raw) {
    return { ok: false };
  }
  return { ok: true };
}

export type SearchKnowledgeInput = z.infer<typeof searchKnowledgeInputSchema>;
export type GetDocumentSectionInput = z.infer<typeof getDocumentSectionInputSchema>;