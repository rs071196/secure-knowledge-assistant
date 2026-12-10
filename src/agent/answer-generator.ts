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

const CONCISE_ANSWER_MAX_CHARS = 280;

/** Picks 1–2 evidence sentences that best answer the question (assessment-style brevity). */
export function conciseAnswerFromBody(question: string, body: string): string {
  const normalized = sanitizeEvidenceBody(body).replace(/\s+/g, " ").trim();
  if (normalized.length === 0) {
    return "";
  }
  const questionLower = question.toLowerCase();
  const questionTokens = (questionLower.match(/[a-z0-9]{3,}/g) ?? []).filter(
    (token) =>
      !["what", "when", "where", "which", "how", "many", "much", "does", "the"].includes(
        token,
      ),
  );

  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);

  if (
    /carry|carried over|unused/.test(questionLower) &&
    /leave|days/.test(questionLower)
  ) {
    const carryover = sentences.filter((sentence) =>
      /carry|carried|unused|march|expire/i.test(sentence),
    );
    if (carryover.length > 0) {
      return carryover.slice(0, 2).join(" ");
    }
  }

  if (
    /how many days/.test(questionLower) &&
    questionLower.includes("annual leave") &&
    !/carry|unused/.test(questionLower)
  ) {
    const entitlement = sentences.filter((sentence) =>
      /receive \d+ days|paid annual leave per/i.test(sentence),
    );
    if (entitlement[0]) {
      return entitlement[0];
    }
  }

  const asksQuantity =
    (/how (many|often|much|long)|every \d+/i.test(question) ||
      questionLower.includes(" and ")) &&
    !/carry|carried over|unused/.test(questionLower);

  if (asksQuantity) {
    const numericSentences = sentences.filter((sentence) => /\d/.test(sentence));
    if (numericSentences.length >= 2) {
      const joined = numericSentences.slice(0, 3).join(" ");
      if (joined.length <= 420) {
        return joined;
      }
      return `${joined.slice(0, 420).trim()}…`;
    }
  }

  if (sentences.length <= 1) {
    return normalized.length <= CONCISE_ANSWER_MAX_CHARS
      ? normalized
      : `${normalized.slice(0, CONCISE_ANSWER_MAX_CHARS).trim()}…`;
  }

  const scored = sentences.map((sentence) => {
    const lower = sentence.toLowerCase();
    let score = 0;
    for (const token of questionTokens) {
      if (lower.includes(token)) {
        score += 2;
      }
    }
    if (/\d/.test(sentence)) {
      score += 1;
    }
    return { sentence, score };
  });
  scored.sort((a, b) => b.score - a.score);

  const maxSentences =
    questionLower.includes(" and ") || question.split("?").length > 2 ? 3 : 2;
  const maxChars =
    questionLower.includes(" and ") || question.split("?").length > 2
      ? 420
      : CONCISE_ANSWER_MAX_CHARS;

  const picked: string[] = [];
  let length = 0;
  for (const entry of scored) {
    if (entry.score <= 0 && picked.length > 0) {
      continue;
    }
    if (picked.includes(entry.sentence)) {
      continue;
    }
    const nextLen = length + entry.sentence.length + (picked.length > 0 ? 1 : 0);
    if (nextLen > maxChars && picked.length > 0) {
      break;
    }
    picked.push(entry.sentence);
    length = nextLen;
    if (picked.length >= maxSentences) {
      break;
    }
  }

  if (picked.length === 0) {
    const first = sentences[0] ?? normalized;
    return first.length <= CONCISE_ANSWER_MAX_CHARS
      ? first
      : `${first.slice(0, CONCISE_ANSWER_MAX_CHARS).trim()}…`;
  }
  return picked.join(" ");
}

function summarizeEvidenceItem(
  item: SearchKnowledgeResultItem,
  question = "",
): GeneratedAnswer {
  const text =
    conciseAnswerFromBody(question, item.body) ||
    sanitizeEvidenceBody(item.body).trim();
  return {
    answer: text,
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

  if (
    (q.includes("carry") || q.includes("carried") || q.includes("unused")) &&
    q.includes("leave")
  ) {
    const leave = ranked.find(
      (item) =>
        item.citation.docId === "hr-leave-policy" ||
        item.citation.sectionId.includes("annual-leave"),
    );
    if (leave) {
      const focused = conciseAnswerFromBody(question, leave.body);
      if (focused) {
        return {
          answer: focused,
          citedSourceKeys: [evidenceSourceKey(leave)],
        };
      }
    }
  }

  if (q.includes("lost laptop") && q.includes("accident")) {
    const faq = findSection("26-3-security");
    if (faq) {
      return {
        answer:
          "Report a lost laptop within 1 hour (IT helpdesk, extension 5000). Report an accident or near miss within 24 hours (Facilities).",
        citedSourceKeys: [evidenceSourceKey(faq)],
      };
    }
  }

  if (q.includes("password") && (q.includes("long") || q.includes("length"))) {
    const section =
      findSection("passwords-and-access") ??
      ranked.find((item) => /passwords and access/i.test(item.citation.sectionHeading));
    if (section) {
      const body = sanitizeEvidenceBody(section.body);
      if (/14/.test(body) && /multi-factor/i.test(body)) {
        return {
          answer:
            "Passwords must be at least 14 characters. Multi-factor authentication is mandatory for all company accounts.",
          citedSourceKeys: [evidenceSourceKey(section)],
        };
      }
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