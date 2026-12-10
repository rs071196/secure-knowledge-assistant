import type { KnowledgeCitation } from "../../src/knowledge/types.js";
import type { CitationSpec, CitationScoreDetail } from "./types.js";

export function citationMatches(
  actual: KnowledgeCitation,
  expected: CitationSpec,
): boolean {
  if (actual.docId !== expected.docId) {
    return false;
  }
  if (actual.sectionId !== expected.sectionId) {
    return false;
  }
  if (expected.sectionHeadingPrefix) {
    if (!actual.sectionHeading.startsWith(expected.sectionHeadingPrefix)) {
      return false;
    }
  }
  return true;
}

function setSatisfied(
  actual: readonly KnowledgeCitation[],
  required: readonly CitationSpec[],
): boolean {
  return required.every((spec) =>
    actual.some((item) => citationMatches(item, spec)),
  );
}

export function scoreCitations(
  actual: readonly KnowledgeCitation[],
  expectedCitations: readonly CitationSpec[],
  acceptableCitationSets?: readonly (readonly CitationSpec[])[],
): CitationScoreDetail {
  if (expectedCitations.length === 0 && !acceptableCitationSets?.length) {
    return {
      correct: actual.length === 0,
      expected: [],
      actual: [...actual],
    };
  }

  if (acceptableCitationSets && acceptableCitationSets.length > 0) {
    const matched = acceptableCitationSets.some((set) =>
      setSatisfied(actual, set),
    );
    if (matched) {
      return {
        correct: true,
        expected: acceptableCitationSets[0] ?? [],
        actual: [...actual],
      };
    }
  }

  if (expectedCitations.length > 0 && setSatisfied(actual, expectedCitations)) {
    return {
      correct: true,
      expected: [...expectedCitations],
      actual: [...actual],
    };
  }

  const primary = acceptableCitationSets?.[0] ?? expectedCitations;
  return {
    correct: false,
    expected: [...primary],
    actual: [...actual],
    message: "No matching citation set found in the response",
  };
}