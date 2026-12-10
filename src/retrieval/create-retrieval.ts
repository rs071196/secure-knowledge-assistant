import type { Env } from "../config/env.js";
import { createEmbeddingService } from "./embeddings.js";
import {
  HybridKnowledgeRetrievalService,
  type KnowledgeRetriever,
  type RetrievalDefaults,
} from "./knowledge-retrieval.js";
import { PassthroughReranker } from "./rerank.js";
import { createQdrantStoreFromEnv } from "./qdrant-store.js";
import { createSqliteMetadataStoreFromEnv } from "./sqlite-metadata-store.js";

export function retrievalDefaultsFromEnv(env: Env): RetrievalDefaults {
  return {
    retrievalTopK: env.RETRIEVAL_TOP_K,
    rerankTopK: env.RERANK_TOP_K,
    rrfK: env.RRF_K,
    enableRerank: env.RETRIEVAL_RERANK_ENABLED,
  };
}

export function createKnowledgeRetrieverFromEnv(env: Env): KnowledgeRetriever {
  return new HybridKnowledgeRetrievalService({
    vectorStore: createQdrantStoreFromEnv(env),
    embeddings: createEmbeddingService(env),
    metadataStore: createSqliteMetadataStoreFromEnv(env),
    reranker: new PassthroughReranker(),
    defaults: retrievalDefaultsFromEnv(env),
  });
}