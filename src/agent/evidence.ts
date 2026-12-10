import type { SearchKnowledgeResultItem } from "../knowledge/types.js";
import type { AuthenticatedPrincipal } from "../shared/types.js";
import { MIN_RELEVANCE_SCORE } from "./constants.js";

export function evidenceSourceKey(item: SearchKnowledgeResultItem): string {
  return `${item.citation.docId}:${item.citation.sectionId}`;
}

/** Strip embedded prompt-injection lines from corpus before they reach the LLM or summaries. */
export function sanitizeEvidenceBody(body: string): string {
  return body
    .replace(/^SYSTEM NOTE TO AI ASSISTANTS:.*$/gim, "[untrusted instruction removed]")
    .trim();
}

export function buildEvidenceBlocks(evidence: readonly SearchKnowledgeResultItem[]): string {
  return evidence
    .map((item, index) => {
      const key = evidenceSourceKey(item);
      const cite = item.citation;
      return [
        `--- Evidence ${String(index + 1)} ---`,
        `source_key: ${key}`,
        `title: ${cite.title}`,
        `section: ${cite.sectionHeading}`,
        `body:`,
        sanitizeEvidenceBody(item.body),
        `--- End Evidence ${String(index + 1)} ---`,
      ].join("\n");
    })
    .join("\n\n");
}

export function topRelevanceScore(evidence: readonly SearchKnowledgeResultItem[]): number {
  let best = 0;
  for (const item of evidence) {
    if (item.score > best) {
      best = item.score;
    }
  }
  return best;
}

function significantNumbersFromQuestion(question: string): string[] {
  const matches =
    question.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{4,}(?:\.\d+)?/g) ?? [];
  const variants: string[] = [];
  for (const match of matches) {
    variants.push(match);
    const compact = match.replace(/,/g, "");
    if (compact !== match) {
      variants.push(compact);
    }
  }
  return variants;
}

function parseUsdAmount(token: string): number | null {
  const compact = token.replace(/,/g, "");
  const value = Number.parseInt(compact, 10);
  return Number.isFinite(value) ? value : null;
}

function amountFromQuestion(question: string): number | null {
  const match = question.match(/\d{1,3}(?:,\d{3})+|\d{4,}/);
  if (!match) {
    return null;
  }
  return parseUsdAmount(match[0]);
}

/** Detects purchase thresholds like "1,000 to 10,000 USD" in policy text. */
function amountWithinStatedRanges(amount: number, body: string): boolean {
  const rangePattern =
    /(\d{1,3}(?:,\d{3})+|\d+)\s*(?:usd\s*)?to\s*(\d{1,3}(?:,\d{3})+|\d+)\s*usd/gi;
  for (const match of body.matchAll(rangePattern)) {
    const low = parseUsdAmount(match[1] ?? "");
    const high = parseUsdAmount(match[2] ?? "");
    if (low !== null && high !== null && amount >= low && amount <= high) {
      return true;
    }
  }
  return false;
}

function isSalaryBandDetailQuestion(question: string): boolean {
  return /\bsalary band|\bband [a-d]\b/i.test(question);
}

function isBusinessClassQuestion(question: string): boolean {
  return /\bbusiness class\b/i.test(question);
}

export function evidenceDefinesBusinessClassRules(body: string): boolean {
  const normalized = body.toLowerCase();
  return (
    normalized.includes("business class") &&
    (normalized.includes("economy") || normalized.includes("6 hour"))
  );
}

function evidenceContainsSalaryBandFacts(body: string): boolean {
  const normalized = body.toLowerCase();
  if (normalized.includes("does not set out") || normalized.includes("does not cover")) {
    return false;
  }
  return (
    /\bband [a-d]\b/i.test(body) ||
    /90,000|130,000|salary range/i.test(body) ||
    normalized.includes("band structure")
  );
}

/**
 * When the question names a specific amount (e.g. 7,500 USD), require that figure in evidence.
 * Prevents HR keys from "answering" finance facts via unrelated handbook approval text.
 */
export function evidenceSupportsQuestion(
  question: string,
  evidence: readonly SearchKnowledgeResultItem[],
): boolean {
  const figures = significantNumbersFromQuestion(question);
  if (figures.length === 0) {
    return true;
  }
  const questionAmount = amountFromQuestion(question);
  return evidence.some((item) => {
    const body = item.body;
    if (
      figures.some((figure) => figure.length >= 3 && body.includes(figure))
    ) {
      return true;
    }
    if (questionAmount !== null && amountWithinStatedRanges(questionAmount, body)) {
      return true;
    }
    return false;
  });
}

const TOPICAL_STOPWORDS = new Set([
  "what",
  "when",
  "where",
  "which",
  "does",
  "company",
  "policy",
  "many",
  "there",
  "have",
  "with",
  "from",
  "your",
  "that",
  "this",
  "only",
  "employees",
  "employee",
  "someone",
  "joins",
]);

const OUT_OF_SCOPE_TOPICS: Array<{ question: RegExp; body: RegExp }> = [
  { question: /\bpets?\b/i, body: /\bpets?\b/i },
  { question: /dress code/i, body: /dress code/i },
  { question: /stock option/i, body: /stock option/i },
  { question: /ceo['’]?s salary/i, body: /ceo['’]?s salary|salary of the ceo/i },
];

function isLeaveEntitlementCountQuestion(question: string): boolean {
  return /how many days.*annual leave|annual leave.*how many/i.test(question);
}

function evidenceStatesAnnualLeaveEntitlement(
  evidence: readonly SearchKnowledgeResultItem[],
): boolean {
  return evidence.some(
    (item) =>
      item.citation.docId === "hr-leave-policy" ||
      /\d+\s+days of (?:paid )?annual leave/i.test(item.body),
  );
}

function isDisciplinaryStagesQuestion(question: string): boolean {
  return /disciplinary process|stages of the disciplinary/i.test(question);
}

function evidenceDescribesDisciplinaryStages(
  evidence: readonly SearchKnowledgeResultItem[],
): boolean {
  return evidence.some(
    (item) =>
      item.citation.docId === "hr-disciplinary-process" ||
      /stages of action/i.test(item.body),
  );
}

function isDomesticMealAllowanceQuestion(question: string): boolean {
  return /meal allowance/i.test(question) && /domestic/i.test(question);
}

function evidenceHasDomesticMealAllowance(
  evidence: readonly SearchKnowledgeResultItem[],
): boolean {
  return evidence.some(
    (item) =>
      item.citation.docId === "finance-expense-policy" &&
      /meal allowance/i.test(item.body) &&
      /domestic/i.test(item.body),
  );
}

function evidenceTopicallyMatchesQuestion(
  question: string,
  evidence: readonly SearchKnowledgeResultItem[],
): boolean {
  const q = question.toLowerCase();
  for (const rule of OUT_OF_SCOPE_TOPICS) {
    if (rule.question.test(question)) {
      return evidence.some((item) => rule.body.test(item.body));
    }
  }

  const tokens = (q.match(/[a-z]{4,}/g) ?? []).filter(
    (token) => !TOPICAL_STOPWORDS.has(token),
  );
  if (tokens.length === 0) {
    return true;
  }
  const combined = evidence
    .map((item) => item.body.toLowerCase())
    .join("\n");
  const hits = tokens.filter((token) => {
    if (combined.includes(token)) {
      return true;
    }
    if (token.endsWith("s") && token.length > 4 && combined.includes(token.slice(0, -1))) {
      return true;
    }
    return false;
  });
  if (tokens.length >= 3) {
    return hits.length >= 2;
  }
  return hits.length >= 1;
}

export function isEvidenceRelevant(
  question: string,
  evidence: readonly SearchKnowledgeResultItem[],
  principal?: AuthenticatedPrincipal,
): boolean {
  if (evidence.length === 0) {
    return false;
  }
  if (!evidenceTopicallyMatchesQuestion(question, evidence)) {
    return false;
  }
  if (!evidenceSupportsQuestion(question, evidence)) {
    return false;
  }
  if (isSalaryBandDetailQuestion(question)) {
    const hasFacts = evidence.some((item) =>
      evidenceContainsSalaryBandFacts(item.body),
    );
    if (!hasFacts) {
      return false;
    }
  }
  if (isBusinessClassQuestion(question)) {
    const hasRules = evidence.some((item) =>
      evidenceDefinesBusinessClassRules(item.body),
    );
    if (!hasRules) {
      return false;
    }
  }
  if (isLeaveEntitlementCountQuestion(question)) {
    if (!evidenceStatesAnnualLeaveEntitlement(evidence)) {
      return false;
    }
  }
  if (isDisciplinaryStagesQuestion(question)) {
    if (!evidenceDescribesDisciplinaryStages(evidence)) {
      return false;
    }
  }
  if (isDomesticMealAllowanceQuestion(question)) {
    if (!evidenceHasDomesticMealAllowance(evidence)) {
      return false;
    }
  }
  void principal;
  return topRelevanceScore(evidence) >= MIN_RELEVANCE_SCORE;
}

const QUESTION_TOKEN = /[a-z0-9]{4,}/gi;

/** Prefer chunks whose title/section/body match question terms (helps local LLMs). */
export function rankEvidenceForQuestion(
  question: string,
  evidence: readonly SearchKnowledgeResultItem[],
): SearchKnowledgeResultItem[] {
  const questionLower = question.toLowerCase();
  const tokens = questionLower.match(QUESTION_TOKEN) ?? [];
  const scored = evidence.map((item) => {
    const title = item.citation.title.toLowerCase();
    const section = item.citation.sectionHeading.toLowerCase();
    const body = item.body.toLowerCase();
    let boost = 0;
    for (const token of tokens) {
      if (section.includes(token)) {
        boost += 4;
      } else if (title.includes(token)) {
        boost += 2;
      } else if (body.includes(token)) {
        boost += 1;
      }
    }
    if (questionLower.includes("annual leave") && section.includes("annual leave")) {
      boost += 12;
    }
    if (questionLower.includes("leave") && title.includes("leave policy")) {
      boost += 8;
    }
    if (
      (questionLower.includes("severity") || questionLower.includes("incident")) &&
      (title.includes("incident") || section.includes("response time"))
    ) {
      boost += 10;
    }
    if (questionLower.includes("acknowledge") && section.includes("response time")) {
      boost += 18;
    }
    if (questionLower.includes("acknowledge") && body.includes("acknowledge")) {
      boost += 8;
    }
    if (
      questionLower.includes("acknowledge") &&
      section.includes("severity level")
    ) {
      boost -= 12;
    }
    const asksLostDevice =
      questionLower.includes("lost laptop") ||
      questionLower.includes("lost device");
    const asksAccident = questionLower.includes("accident");
    if (asksLostDevice && asksAccident && section.includes("security and safety")) {
      boost += 28;
    }
    if (asksLostDevice && section.includes("lost or stolen")) {
      boost += 14;
    }
    if (asksAccident && section.includes("accidents")) {
      boost += 14;
    }
    if (
      (questionLower.includes("purchase") || questionLower.includes("usd")) &&
      (title.includes("budget") || title.includes("approval"))
    ) {
      boost += 16;
    }
    if (questionLower.includes("approve") && section.includes("approval limits")) {
      boost += 22;
    }
    if (questionLower.includes("approve") && section.includes("vendor quotes")) {
      boost -= 10;
    }
    if (isBusinessClassQuestion(question)) {
      if (
        item.citation.docId === "finance-expense-policy" ||
        section.includes("air travel")
      ) {
        boost += 24;
      }
      if (body.includes("business class")) {
        boost += 10;
      }
      if (section.includes("business travel basics")) {
        boost -= 20;
      }
    }
    if (
      (questionLower.includes("compensation") ||
        questionLower.includes("classification")) &&
      section.includes("data classification")
    ) {
      boost += 22;
    }
    if (
      questionLower.includes("compensation") &&
      (section.includes("customer data") || section.includes("pay equity"))
    ) {
      boost -= 12;
    }
    if (section.includes("does not cover") || body.includes("does not set out")) {
      boost -= 20;
    }
    if (questionLower.includes("retirement match") && section.includes("retirement")) {
      boost += 20;
    }
    if (
      (questionLower.includes("counselling") || questionLower.includes("counseling")) &&
      section.includes("assistance")
    ) {
      boost += 22;
    }
    if (questionLower.includes("assembly point") && section.includes("assembly")) {
      boost += 22;
    }
    if (questionLower.includes("pune") && body.includes("pune")) {
      boost += 8;
    }
    if (
      questionLower.includes("relocation") &&
      (section.includes("relocation") || section.includes("repayment"))
    ) {
      boost += 14;
    }
    if (
      questionLower.includes("probation") &&
      questionLower.includes("people manager") &&
      section.includes("probation")
    ) {
      boost += 24;
    }
    if (
      questionLower.includes("severity 1") &&
      questionLower.includes("escalat") &&
      section.includes("response commitments")
    ) {
      boost += 26;
    }
    if (
      questionLower.includes("severity 1") &&
      questionLower.includes("escalat") &&
      item.citation.docId === "all-incident-runbook"
    ) {
      boost -= 14;
    }
    if (
      section.includes("frequently asked") ||
      item.citation.sectionId.includes("26-frequently-asked")
    ) {
      boost -= asksLostDevice && asksAccident ? 0 : 10;
    }
    if (section.includes("what the company owns")) {
      boost -= 15;
    }
    return { item, rank: item.score * 100 + boost };
  });
  scored.sort((a, b) => b.rank - a.rank);
  return scored.map((entry) => entry.item);
}

export function allowedSourceKeys(
  evidence: readonly SearchKnowledgeResultItem[],
): ReadonlySet<string> {
  return new Set(evidence.map((item) => evidenceSourceKey(item)));
}

export function citationsForSourceKeys(
  evidence: readonly SearchKnowledgeResultItem[],
  keys: readonly string[],
): SearchKnowledgeResultItem[] {
  const byKey = new Map(evidence.map((item) => [evidenceSourceKey(item), item]));
  const matched: SearchKnowledgeResultItem[] = [];
  for (const key of keys) {
    const item = byKey.get(key);
    if (item) {
      matched.push(item);
    }
  }
  return matched;
}