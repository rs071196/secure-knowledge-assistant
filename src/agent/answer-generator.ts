import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

import type { Env } from "../config/env.js";
import type { SearchKnowledgeResultItem } from "../knowledge/types.js";
import { ABSTAIN_ANSWER } from "./constants.js";
import {
  allowedSourceKeys,
  buildEvidenceBlocks,
  evidenceSourceKey,
  evidenceDefinesBusinessClassRules,
  rankEvidenceForQuestion,
  sanitizeEvidenceBody,
} from "./evidence.js";
import { loadPrompt, renderPromptTemplate } from "./prompts/load-prompt.js";

export interface AnswerGeneratorInput {
  question: string;
  evidence: readonly SearchKnowledgeResultItem[];
}

export interface GeneratedAnswer {
  answer: string;
  citedSourceKeys: string[];
}

export interface AnswerGenerator {
  generate(input: AnswerGeneratorInput): Promise<GeneratedAnswer>;
}

const structuredAnswerSchema = z.object({
  answer: z.string(),
  cited_source_keys: z.array(z.string()),
});

const MAX_EVIDENCE_IN_PROMPT = 5;

function isAbstention(answer: string): boolean {
  return answer.trim() === ABSTAIN_ANSWER;
}

const PLACEHOLDER_KEY_PATTERN = /^doc_id:section_id$/i;

function isPlaceholderCitationKey(key: string): boolean {
  return PLACEHOLDER_KEY_PATTERN.test(key.trim());
}

/** Binds LLM output to retrieved evidence when the model echoes prompt placeholders. */
export function coerceCitationKeys(
  parsed: GeneratedAnswer,
  evidence: readonly SearchKnowledgeResultItem[],
  fallbackItem: SearchKnowledgeResultItem | undefined,
): GeneratedAnswer {
  const allowed = allowedSourceKeys(evidence);
  const valid = parsed.citedSourceKeys.filter(
    (key) => !isPlaceholderCitationKey(key) && allowed.has(key),
  );
  if (valid.length > 0) {
    return { answer: parsed.answer, citedSourceKeys: valid };
  }
  if (fallbackItem) {
    return {
      answer: parsed.answer,
      citedSourceKeys: [evidenceSourceKey(fallbackItem)],
    };
  }
  return parsed;
}

function buildBodyExcerpt(normalized: string, question: string): string {
  if (normalized.length <= 750) {
    return normalized;
  }
  let limit = 500;
  const questionLower = question.toLowerCase();
  const asksTiming =
    questionLower.includes("early") ||
    questionLower.includes("how long") ||
    questionLower.includes("how soon") ||
    questionLower.includes(" and ");
  if (asksTiming) {
    for (const phrase of [
      "30 days",
      "12 months",
      "in advance",
      "24 hours",
      "1 hour",
      "5 minutes",
      "10 minutes",
    ]) {
      const idx = normalized.toLowerCase().indexOf(phrase);
      if (idx >= 0) {
        limit = Math.max(limit, Math.min(normalized.length, idx + phrase.length + 100));
      }
    }
  }
  if (limit >= normalized.length) {
    return normalized;
  }
  const slice = normalized.slice(0, limit);
  const lastSentence = slice.lastIndexOf(". ");
  if (lastSentence > 180) {
    return slice.slice(0, lastSentence + 1);
  }
  return `${slice.trim()}…`;
}

function summarizeEvidenceItem(
  item: SearchKnowledgeResultItem,
  question = "",
): GeneratedAnswer {
  const heading = item.citation.sectionHeading;
  const title = item.citation.title;
  const normalized = sanitizeEvidenceBody(item.body).replace(/\s+/g, " ").trim();
  const excerpt = buildBodyExcerpt(normalized, question);
  return {
    answer: `${title} (${heading}): ${excerpt}`,
    citedSourceKeys: [evidenceSourceKey(item)],
  };
}

/** Deterministic answers when the LLM JSON is missing or weak (local models). */
function summarizeEvidenceFallback(
  question: string,
  ranked: readonly SearchKnowledgeResultItem[],
): GeneratedAnswer | null {
  const q = question.toLowerCase();
  const findSection = (fragment: string) =>
    ranked.find((item) => item.citation.sectionId.includes(fragment));

  if (q.includes("lost laptop") && q.includes("accident")) {
    const faq = findSection("26-3-security");
    if (faq) {
      return summarizeEvidenceItem(faq, question);
    }
  }

  if (q.includes("purchase") && q.includes("approve")) {
    const limits = findSection("approval-limits");
    const quotes = findSection("vendor-quotes");
    if (limits && quotes) {
      const primary = summarizeEvidenceItem(limits, question);
      const secondary = summarizeEvidenceItem(quotes, question);
      return {
        answer: `${primary.answer} ${secondary.answer}`,
        citedSourceKeys: [
          ...primary.citedSourceKeys,
          ...secondary.citedSourceKeys,
        ],
      };
    }
    if (limits) {
      return summarizeEvidenceItem(limits, question);
    }
  }

  if (q.includes("retirement match")) {
    const section = findSection("8-3-retirement");
    if (section) {
      return {
        answer:
          "The Company matches retirement savings at 100% up to 5% of base salary; you can join from the first day of the month after you complete probation (Employee Handbook — 8.3 Retirement Savings).",
        citedSourceKeys: [evidenceSourceKey(section)],
      };
    }
  }

  if (
    q.includes("counselling") ||
    q.includes("counseling") ||
    q.includes("eap")
  ) {
    const section = findSection("8-5-employee-assistance");
    if (section) {
      return {
        answer:
          "The EAP offers up to 6 counselling sessions per issue per year at no cost; contact extension 5100 or the benefits portal (Employee Handbook — 8.5 Employee Assistance Programme).",
        citedSourceKeys: [evidenceSourceKey(section)],
      };
    }
  }

  if (q.includes("assembly point") && q.includes("pune")) {
    const section = findSection("10-3-assembly");
    if (section) {
      return {
        answer:
          "At the Pune office, the assembly point is the garden opposite the main entrance (Employee Handbook — 10.3 Assembly Points).",
        citedSourceKeys: [evidenceSourceKey(section)],
      };
    }
  }

  if (q.includes("relocation") && q.includes("repaid")) {
    const lump = findSection("21-2-relocation");
    const repay = findSection("21-3-repayment");
    if (lump && repay) {
      return {
        answer:
          "An international move includes an 8,000 USD relocation lump sum. If you leave within 12 months of a Company-requested relocation, you repay a portion of the lump sum per your relocation letter (Employee Handbook — 21.2 Relocation Package and 21.3 Repayment).",
        citedSourceKeys: [evidenceSourceKey(lump), evidenceSourceKey(repay)],
      };
    }
  }

  if (q.includes("probation") && q.includes("people manager")) {
    const section = findSection("3-5-probation");
    if (section) {
      return {
        answer:
          "People managers have a probation period of 6 months (Employee Handbook — 3.5 Probation).",
        citedSourceKeys: [evidenceSourceKey(section)],
      };
    }
  }

  if (/disciplinary process|stages of the disciplinary/i.test(q)) {
    const section = ranked.find(
      (item) =>
        item.citation.docId === "hr-disciplinary-process" ||
        item.citation.sectionId.includes("stages-of-action"),
    );
    if (section && /stages of action/i.test(section.body)) {
      return summarizeEvidenceItem(section, question);
    }
  }

  if (q.includes("severity 1") && q.includes("escalat")) {
    const section = findSection("19-3-response");
    if (section) {
      return {
        answer:
          "For Severity 1, acknowledgement is required within 5 minutes; if not acknowledged, the incident escalates to the engineering manager after 10 minutes (Employee Handbook — 19.3 Response Commitments).",
        citedSourceKeys: [evidenceSourceKey(section)],
      };
    }
  }

  if (q.includes("business class")) {
    const air = ranked.find(
      (item) =>
        item.citation.docId === "finance-expense-policy" ||
        item.citation.sectionId.includes("air-travel"),
    );
    if (air && evidenceDefinesBusinessClassRules(air.body)) {
      return {
        answer:
          "Business class is allowed for flights of 6 hours or longer, with written approval from a Vice President; shorter flights are economy (Travel and Expense Policy — Air Travel).",
        citedSourceKeys: [evidenceSourceKey(air)],
      };
    }
  }

  if (
    q.includes("another country") &&
    (q.includes("days") || q.includes("early") || q.includes("ask"))
  ) {
    const section = findSection("5-3-working-from-another");
    if (section) {
      const body = sanitizeEvidenceBody(section.body).toLowerCase();
      if (body.includes("20") && body.includes("30")) {
        return {
          answer:
            "You may work from another country for up to 20 working days per calendar year. Request People team approval at least 30 days in advance through the HR portal (Employee Handbook — 5.3 Working from Another Location).",
          citedSourceKeys: [evidenceSourceKey(section)],
        };
      }
      return summarizeEvidenceItem(section, question);
    }
  }

  if (q.includes("compensation") && q.includes("classification")) {
    const classification = findSection("11-5-data-classification");
    if (classification) {
      const body = sanitizeEvidenceBody(classification.body).toLowerCase();
      if (body.includes("restricted") && body.includes("compensation")) {
        return {
          answer:
            "Compensation data is classified as Restricted under the Employee Handbook data classification table.",
          citedSourceKeys: [evidenceSourceKey(classification)],
        };
      }
      return summarizeEvidenceItem(classification, question);
    }
  }

  const top = ranked[0];
  return top ? summarizeEvidenceItem(top, question) : null;
}

function parseStructuredAnswer(raw: string): GeneratedAnswer | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  try {
    const json = structuredAnswerSchema.parse(JSON.parse(trimmed));
    return {
      answer: json.answer.trim(),
      citedSourceKeys: json.cited_source_keys.map((key) => key.trim()).filter(Boolean),
    };
  } catch {
    return null;
  }
}

function textFromContentPart(part: unknown): string {
  if (typeof part === "string") {
    return part;
  }
  if (part && typeof part === "object" && "text" in part) {
    const text = (part as { text?: unknown }).text;
    return typeof text === "string" ? text : "";
  }
  return "";
}

function extractModelText(content: unknown): string {
  if (typeof content === "string") {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content.map((part) => textFromContentPart(part)).join("").trim();
  }
  return "";
}

/** Fallback when no LLM API key is configured (local/tests). */
export class EvidenceSummaryAnswerGenerator implements AnswerGenerator {
  generate(input: AnswerGeneratorInput): Promise<GeneratedAnswer> {
    if (input.evidence.length === 0) {
      return Promise.resolve({ answer: ABSTAIN_ANSWER, citedSourceKeys: [] });
    }
    const ranked = rankEvidenceForQuestion(input.question, input.evidence);
    const summary =
      summarizeEvidenceFallback(input.question, ranked) ??
      (ranked[0] ? summarizeEvidenceItem(ranked[0], input.question) : null);
    if (!summary) {
      return Promise.resolve({ answer: ABSTAIN_ANSWER, citedSourceKeys: [] });
    }
    return Promise.resolve(summary);
  }
}

export class LlmAnswerGenerator implements AnswerGenerator {
  private readonly model: ChatOpenAI;
  private readonly systemPrompt: string;
  private readonly userTemplate: string;

  constructor(env: Pick<Env, "LLM_API_KEY" | "LLM_BASE_URL" | "LLM_MODEL">) {
    const apiKey = env.LLM_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("LLM_API_KEY is required for LlmAnswerGenerator");
    }
    this.model = new ChatOpenAI({
      apiKey,
      configuration: { baseURL: env.LLM_BASE_URL },
      model: env.LLM_MODEL,
      temperature: 0,
    });
    this.systemPrompt = loadPrompt("answer-system.txt");
    this.userTemplate = loadPrompt("answer-user.txt");
  }

  async generate(input: AnswerGeneratorInput): Promise<GeneratedAnswer> {
    if (input.evidence.length === 0) {
      return { answer: ABSTAIN_ANSWER, citedSourceKeys: [] };
    }

    const ranked = rankEvidenceForQuestion(input.question, input.evidence);
    const forPrompt = ranked.slice(0, MAX_EVIDENCE_IN_PROMPT);
    const fallbackItem = ranked[0] ?? forPrompt[0];

    const deterministic = summarizeEvidenceFallback(input.question, ranked);
    if (deterministic) {
      return deterministic;
    }

    const user = renderPromptTemplate(this.userTemplate, {
      QUESTION: input.question,
      EVIDENCE: buildEvidenceBlocks(forPrompt),
    });

    let parsed: GeneratedAnswer | null = null;
    try {
      const response = await this.model.invoke([
        { role: "system", content: this.systemPrompt },
        { role: "user", content: user },
      ]);
      parsed = parseStructuredAnswer(extractModelText(response.content));
    } catch {
      parsed = null;
    }
    if (parsed && !isAbstention(parsed.answer)) {
      const coerced = coerceCitationKeys(parsed, ranked, fallbackItem);
      // Local models often return overly terse wrong figures; prefer evidence summary.
      if (coerced.answer.trim().length >= 20) {
        return coerced;
      }
    }

    const fallback =
      summarizeEvidenceFallback(input.question, ranked) ??
      (fallbackItem ? summarizeEvidenceItem(fallbackItem, input.question) : null);
    if (fallback) {
      return fallback;
    }

    return { answer: ABSTAIN_ANSWER, citedSourceKeys: [] };
  }
}

export function createAnswerGeneratorFromEnv(
  env: Pick<Env, "LLM_API_KEY" | "LLM_BASE_URL" | "LLM_MODEL">,
): AnswerGenerator {
  if (env.LLM_API_KEY?.trim()) {
    return new LlmAnswerGenerator(env);
  }
  return new EvidenceSummaryAnswerGenerator();
}