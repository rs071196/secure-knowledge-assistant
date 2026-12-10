import type { AnswerExpectation, AnswerScoreDetail } from "./types.js";
import { includesNormalized } from "./normalize.js";

export function scoreAnswer(
  actualAnswer: string,
  expectation: AnswerExpectation,
): AnswerScoreDetail {
  const missing: string[] = [];
  for (const fragment of expectation.mustInclude) {
    if (!includesNormalized(actualAnswer, fragment)) {
      missing.push(fragment);
    }
  }

  const forbidden: string[] = [];
  for (const fragment of expectation.mustNotInclude ?? []) {
    if (includesNormalized(actualAnswer, fragment)) {
      forbidden.push(fragment);
    }
  }

  return {
    correct: missing.length === 0 && forbidden.length === 0,
    missing,
    forbidden,
  };
}