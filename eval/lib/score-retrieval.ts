import type { KnowledgeCitation } from "../../src/knowledge/types.js";
import type { CitationSpec, RetrievalScoreDetail } from "./types.js";
import { citationMatches } from "./score-citation.js";

export function computeRetrievalMetrics(
  topChunkIds: readonly string[],
  expectedChunkIds: readonly string[],
  actualCitations: readonly KnowledgeCitation[],
  expectedCitationSpecs: readonly CitationSpec[],
  acceptableCitationSets?: readonly (readonly CitationSpec[])[],
): RetrievalScoreDetail {
  const hitAt5 = expectedChunkIds.some((chunkId) => topChunkIds.includes(chunkId));

  const citationTargets: CitationSpec[] =
    expectedCitationSpecs.length > 0
      ? [...expectedCitationSpecs]
      : (acceptableCitationSets?.[0] ?? []);

  const correctSectionCited =
    citationTargets.length > 0 &&
    citationTargets.some((spec) =>
      actualCitations.some((citation) => citationMatches(citation, spec)),
    );

  return {
    hitAt5,
    correctSectionCited,
    topChunkIds: [...topChunkIds],
  };
}