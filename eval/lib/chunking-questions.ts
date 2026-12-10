import type { AnswerQuestionFixture } from "./types.js";

export const PRECISION_SENSITIVE_IDS = new Set(["Q31", "Q35"]);

const CHUNKING_RANGE = { min: 15, max: 35 } as const;

export function chunkingQuestionNumber(id: string): number | null {
  const match = /^Q(\d+)$/i.exec(id.trim());
  if (!match) {
    return null;
  }
  return Number.parseInt(match[1] ?? "", 10);
}

export function isChunkingExperimentQuestion(id: string): boolean {
  const number = chunkingQuestionNumber(id);
  if (number === null) {
    return false;
  }
  return number >= CHUNKING_RANGE.min && number <= CHUNKING_RANGE.max;
}

export function filterChunkingQuestions(
  fixtures: readonly AnswerQuestionFixture[],
): AnswerQuestionFixture[] {
  return fixtures
    .filter((fixture) => isChunkingExperimentQuestion(fixture.id))
    .sort(
      (left, right) =>
        (chunkingQuestionNumber(left.id) ?? 0) -
        (chunkingQuestionNumber(right.id) ?? 0),
    );
}

export function isPrecisionSensitiveQuestion(id: string): boolean {
  return PRECISION_SENSITIVE_IDS.has(id);
}