/**
 * Converts a natural-language query into an FTS5 MATCH expression.
 * Long questions use OR across content terms so sections are not required
 * to contain every stopword (e.g. runbook "acknowledge" vs question "acknowledged").
 */

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "for",
  "is",
  "are",
  "be",
  "do",
  "does",
  "did",
  "how",
  "what",
  "when",
  "where",
  "who",
  "which",
  "must",
  "can",
  "could",
  "should",
  "would",
  "quickly",
  "many",
  "much",
  "within",
  "from",
  "with",
  "about",
  "that",
  "this",
  "i",
  "my",
  "me",
  "we",
  "our",
  "you",
  "your",
  "employees",
  "employee",
  "company",
  "policy",
  "policies",
]);

/** Light suffix trim so "acknowledged" can match indexed "acknowledge". */
function lexicalToken(raw: string): string | null {
  const token = raw.toLowerCase().trim();
  if (token.length <= 1) {
    return null;
  }
  if (STOPWORDS.has(token)) {
    return null;
  }
  if (token.length > 5 && token.endsWith("ed")) {
    return token.slice(0, -1);
  }
  if (token.length > 6 && token.endsWith("ing")) {
    return token.slice(0, -3);
  }
  return token;
}

function quoteFtsToken(token: string): string {
  return `"${token.replace(/"/g, '""')}"`;
}

export function toFtsMatchQuery(query: string): string | null {
  const tokens = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .map((part) => lexicalToken(part))
    .filter((token): token is string => token !== null);

  const unique = [...new Set(tokens)];
  if (unique.length === 0) {
    return null;
  }

  const parts = unique.map((token) => quoteFtsToken(token));
  if (unique.length <= 2) {
    return parts.join(" AND ");
  }
  return parts.join(" OR ");
}