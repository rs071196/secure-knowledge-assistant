export type RetrievalChannel = "semantic" | "lexical";

export interface RrfRankedChunk {
  chunkId: string;
  score: number;
  channels: RetrievalChannel[];
}

export interface ReciprocalRankFusionInput {
  semanticOrder?: readonly string[];
  lexicalOrder?: readonly string[];
  k?: number;
}

const DEFAULT_RRF_K = 60;

/**
 * Reciprocal Rank Fusion across ranked chunk id lists.
 * @see https://plg.uwaterloo.ca/~gvcormac/cormac/cormac06RR.pdf
 */
export function reciprocalRankFusion(
  input: ReciprocalRankFusionInput,
): RrfRankedChunk[] {
  const k = input.k ?? DEFAULT_RRF_K;
  const fused = new Map<string, { score: number; channels: Set<RetrievalChannel> }>();

  const addRanking = (
    chunkIds: readonly string[],
    channel: RetrievalChannel,
  ): void => {
    chunkIds.forEach((chunkId, index) => {
      const contribution = 1 / (k + index + 1);
      const existing = fused.get(chunkId);
      if (existing) {
        existing.score += contribution;
        existing.channels.add(channel);
        return;
      }
      fused.set(chunkId, {
        score: contribution,
        channels: new Set([channel]),
      });
    });
  };

  if (input.semanticOrder) {
    addRanking(input.semanticOrder, "semantic");
  }
  if (input.lexicalOrder) {
    addRanking(input.lexicalOrder, "lexical");
  }

  return [...fused.entries()]
    .map(([chunkId, value]) => ({
      chunkId,
      score: value.score,
      channels: [...value.channels].sort(),
    }))
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return left.chunkId.localeCompare(right.chunkId);
    });
}