import type { ChunkMode } from "../../src/config/env.js";
import { loadEnv } from "../../src/config/env.js";

/** Shared retrieval knobs for eval and chunking experiments (not tuned per question). */
export interface EvalRetrievalSettings {
  retrievalTopK: number;
  rerankTopK: number;
  rrfK: number;
  enableRerank: boolean;
  embeddingModel: string;
  chunkMode?: ChunkMode;
}

export function defaultEvalRetrievalSettings(
  env = loadEnv(),
): EvalRetrievalSettings {
  return {
    retrievalTopK: env.RETRIEVAL_TOP_K,
    rerankTopK: env.RERANK_TOP_K,
    rrfK: env.RRF_K,
    enableRerank: env.RETRIEVAL_RERANK_ENABLED,
    embeddingModel: env.EMBEDDING_MODEL,
  };
}