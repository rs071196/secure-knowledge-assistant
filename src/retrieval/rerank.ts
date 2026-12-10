export interface RerankCandidate {
  chunkId: string;
  content: string;
  score: number;
}

export interface Reranker {
  rerank(
    query: string,
    candidates: readonly RerankCandidate[],
  ): Promise<RerankCandidate[]>;
}

/** Returns candidates unchanged (default when reranking is disabled). */
export class PassthroughReranker implements Reranker {
  rerank(
    _query: string,
    candidates: readonly RerankCandidate[],
  ): Promise<RerankCandidate[]> {
    return Promise.resolve([...candidates]);
  }
}