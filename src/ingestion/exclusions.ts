import path from "node:path";

const EXCLUDED_PATH_PATTERNS = [
  /test_questions/i,
  /answer[-_]?key/i,
  /(?:^|[/\\])eval(?:[/\\]|$)/i,
] as const;

/** Returns true when a corpus path must not be indexed (answer key, eval fixtures, etc.). */
export function isExcludedCorpusPath(filePath: string): boolean {
  const normalized = filePath.split(path.sep).join("/");
  return EXCLUDED_PATH_PATTERNS.some((pattern) => pattern.test(normalized));
}