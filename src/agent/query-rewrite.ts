/**
 * Deterministic single-shot query rewrite (server-side; no LLM authorization).
 */
export function rewriteQueryForRetrieval(question: string): string {
  const trimmed = question.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("incident") ||
    lower.includes("severity") ||
    lower.includes("runbook") ||
    lower.includes("on-call")
  ) {
    return `${trimmed} incident response runbook`;
  }
  if (
    lower.includes("business class") ||
    lower.includes("economy class") ||
    lower.includes("meal allowance") ||
    lower.includes("expense") ||
    lower.includes("receipt") ||
    lower.includes("air travel") ||
    lower.includes("hotel") && lower.includes("night")
  ) {
    return `${trimmed} travel expense policy finance`;
  }
  if (
    lower.includes("annual leave") ||
    lower.includes("probation") ||
    lower.includes("handbook") ||
    lower.includes("grievance") ||
    lower.includes("assembly point") ||
    lower.includes("office hours") ||
    (lower.includes("office") && (lower.includes("hour") || lower.includes("open")))
  ) {
    return `${trimmed} employee handbook`;
  }
  return trimmed;
}