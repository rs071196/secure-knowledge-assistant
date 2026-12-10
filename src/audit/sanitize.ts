const MAX_QUERY_LENGTH = 500;

const KEY_LIKE = /\b(?:hr|finance|general|revoked)_[a-z0-9_-]+\b/gi;
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+/=-]+\b/gi;
const API_KEY_ASSIGNMENT =
  /\b(?:api[_-]?key|authorization)\s*[:=]\s*\S+/gi;
const EMBEDDING_LIKE = /\[[\s]*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){8,}[\s]*\]/g;

const FORBIDDEN_QUERY_MARKERS = [
  "chunk_id",
  "embedding",
  '"body":',
  '"content":',
  "source_path",
] as const;

export function sanitizeAuditQuery(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const redacted = trimmed
    .replace(KEY_LIKE, "[redacted_key]")
    .replace(BEARER_TOKEN, "Bearer [redacted]")
    .replace(API_KEY_ASSIGNMENT, "[redacted_credentials]")
    .replace(EMBEDDING_LIKE, "[redacted_embedding]");

  const lowered = redacted.toLowerCase();
  for (const marker of FORBIDDEN_QUERY_MARKERS) {
    if (lowered.includes(marker)) {
      return null;
    }
  }

  if (redacted.length <= MAX_QUERY_LENGTH) {
    return redacted;
  }
  return `${redacted.slice(0, MAX_QUERY_LENGTH)}…`;
}
