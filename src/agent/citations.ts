import type { KnowledgeCitation, SearchKnowledgeResultItem } from "../knowledge/types.js";
import { evidenceSourceKey } from "./evidence.js";

export function evidenceCitations(
  evidence: readonly SearchKnowledgeResultItem[],
  limit = 3,
): KnowledgeCitation[] {
  const seen = new Set<string>();
  const citations: KnowledgeCitation[] = [];

  for (const item of evidence) {
    const key = evidenceSourceKey(item);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    citations.push({ ...item.citation });
    if (citations.length >= limit) {
      break;
    }
  }

  return citations;
}