export type { EmbeddingService } from "./embeddings.js";
export { createEmbeddingService } from "./embeddings.js";
export { buildTeamAclFilter } from "./filters.js";
export type { AclFilterOptions, QdrantPayloadFilter } from "./filters.js";
export { sectionChunkToPayload } from "./payload.js";
export { chunkIdToPointId } from "./point-id.js";
export {
  createQdrantStoreFromEnv,
  QdrantVectorStore,
} from "./qdrant-store.js";
export type { QdrantStoreOptions } from "./qdrant-store.js";
export type {
  ChunkVectorPayload,
  EnsureCollectionOptions,
  VectorSearchHit,
  VectorSearchOptions,
  VectorStoreHealth,
  VectorUpsertRecord,
} from "./types.js";
export type { VectorStore } from "./vector-store.js";
export type { ChunkCitation } from "./citations.js";
export { filterAuthorizedChunks, toChunkCitation } from "./citations.js";
export {
  createKnowledgeRetrieverFromEnv,
  retrievalDefaultsFromEnv,
} from "./create-retrieval.js";
export { toFtsMatchQuery } from "./fts-query.js";
export {
  HybridKnowledgeRetrievalService,
  type KnowledgeRetrievalHit,
  type KnowledgeRetrievalOptions,
  type KnowledgeRetrievalRequest,
  type KnowledgeRetriever,
  type RetrievalDefaults,
} from "./knowledge-retrieval.js";
export type {
  LatestDocumentSourceRow,
  LexicalSearchHit,
  LexicalSearchOptions,
  MetadataStore,
  StoredChunkRecord,
} from "./metadata-store.js";
export { PassthroughReranker, type RerankCandidate, type Reranker } from "./rerank.js";
export {
  reciprocalRankFusion,
  type ReciprocalRankFusionInput,
  type RetrievalChannel,
  type RrfRankedChunk,
} from "./rrf.js";
export {
  createSqliteMetadataStoreFromEnv,
  SqliteMetadataStore,
} from "./sqlite-metadata-store.js";