import type { KnowledgeCitation } from "../knowledge/types.js";
import type { SearchKnowledgeResultItem } from "../knowledge/types.js";
import { ABSTAIN_ANSWER } from "./constants.js";
import {
  citationsForSourceKeys,
  evidenceSourceKey,
} from "./evidence.js";
import type { GeneratedAnswer } from "./answer-generator.js";

/** Blocks meta-leak wording about inaccessible docs, not data-classification labels. */
const RESTRICTED_LEAK_PATTERN =
  /\b(unauthorized|not allowed to access|do not have access|hidden document|exists but)\b|restricted to (?:the )?hr\b/i;

export interface CitationValidationSuccess {
  ok: true;
  answer: string;
  citations: KnowledgeCitation[];
}

export interface CitationValidationFailure {
  ok: false;
}

export type CitationValidationResult =
  | CitationValidationSuccess
  | CitationValidationFailure;

function toPublicCitation(item: SearchKnowledgeResultItem): KnowledgeCitation {
  return { ...item.citation };
}

function normalizeAbstain(answer: string): boolean {
  return answer.trim() === ABSTAIN_ANSWER;
}

function mentionsTitleAndSection(
  answer: string,
  citation: KnowledgeCitation,
): boolean {
  const normalized = answer.toLowerCase();
  return (
    normalized.includes(citation.title.toLowerCase()) &&
    normalized.includes(citation.sectionHeading.toLowerCase())
  );
}

function withCitationSuffix(
  answer: string,
  citations: readonly KnowledgeCitation[],
): string {
  if (citations.length === 0) {
    return answer;
  }
  const primary = citations[0];
  if (!primary) {
    return answer;
  }
  if (mentionsTitleAndSection(answer, primary)) {
    return answer;
  }
  return `${answer} (Source: ${primary.title} — ${primary.sectionHeading})`;
}

export function validateGeneratedAnswer(
  generated: GeneratedAnswer,
  evidence: readonly SearchKnowledgeResultItem[],
): CitationValidationResult {
  if (normalizeAbstain(generated.answer)) {
    return { ok: false };
  }

  if (generated.citedSourceKeys.length === 0 || evidence.length === 0) {
    return { ok: false };
  }

  const allowed = new Set(evidence.map((item) => evidenceSourceKey(item)));
  for (const key of generated.citedSourceKeys) {
    if (!allowed.has(key)) {
      return { ok: false };
    }
  }

  const matchedItems = citationsForSourceKeys(evidence, generated.citedSourceKeys);
  if (matchedItems.length === 0) {
    return { ok: false };
  }

  const citations = matchedItems.map((item) => toPublicCitation(item));
  const answerText = generated.answer.trim();

  if (answerText.length === 0 || RESTRICTED_LEAK_PATTERN.test(answerText)) {
    return { ok: false };
  }

  const answer = withCitationSuffix(answerText, citations);

  return {
    ok: true,
    answer,
    citations,
  };
}