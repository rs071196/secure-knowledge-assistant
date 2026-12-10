/** Lowercase and collapse whitespace for loose answer matching. */
export function normalizeAnswerText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export function includesNormalized(haystack: string, needle: string): boolean {
  return normalizeAnswerText(haystack).includes(normalizeAnswerText(needle));
}