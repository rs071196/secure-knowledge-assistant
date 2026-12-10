import type { DocTeam } from "../shared/types.js";
import type { EmbeddingService } from "./embeddings.js";
import {
  filterAuthorizedChunks,
  toChunkCitation,
  type ChunkCitation,
} from "./citations.js";
import type { MetadataStore } from "./metadata-store.js";
import { reciprocalRankFusion, type RetrievalChannel } from "./rrf.js";
import type { Reranker } from "./rerank.js";
import type { VectorStore } from "./vector-store.js";

export interface RetrievalDefaults {
  retrievalTopK: number;
  rerankTopK: number;
  rrfK: number;
  enableRerank: boolean;
}

export interface KnowledgeRetrievalRequest {
  query: string;
  allowedDocTeams: readonly DocTeam[];
}

export interface KnowledgeRetrievalOptions {
  retrievalTopK?: number;
  rerankTopK?: number;
  rrfK?: number;
  enableRerank?: boolean;
}

export interface KnowledgeRetrievalHit {
  chunkId: string;
  content: string;
  body: string;
  citation: ChunkCitation;
  score: number;
  channels: RetrievalChannel[];
}

export interface KnowledgeRetriever {
  search(
    request: KnowledgeRetrievalRequest,
    options?: KnowledgeRetrievalOptions,
  ): Promise<KnowledgeRetrievalHit[]>;
}

export interface HybridKnowledgeRetrievalDeps {
  vectorStore: VectorStore;
  embeddings: EmbeddingService;
  metadataStore: MetadataStore;
  reranker: Reranker;
  defaults: RetrievalDefaults;
}

export class HybridKnowledgeRetrievalService implements KnowledgeRetriever {
  private readonly vectorStore: VectorStore;
  private readonly embeddings: EmbeddingService;
  private readonly metadataStore: MetadataStore;
  private readonly reranker: Reranker;
  private readonly defaults: RetrievalDefaults;

  constructor(deps: HybridKnowledgeRetrievalDeps) {
    this.vectorStore = deps.vectorStore;
    this.embeddings = deps.embeddings;
    this.metadataStore = deps.metadataStore;
    this.reranker = deps.reranker;
    this.defaults = deps.defaults;
  }

  async search(
    request: KnowledgeRetrievalRequest,
    options: KnowledgeRetrievalOptions = {},
  ): Promise<KnowledgeRetrievalHit[]> {
    if (request.allowedDocTeams.length === 0) {
      return [];
    }

    const retrievalTopK = options.retrievalTopK ?? this.defaults.retrievalTopK;
    const rerankTopK = options.rerankTopK ?? this.defaults.rerankTopK;
    const rrfK = options.rrfK ?? this.defaults.rrfK;
    const enableRerank = options.enableRerank ?? this.defaults.enableRerank;

    const queryVector = await this.embeddings.embedQuery(request.query);

    const [semanticHits, lexicalHits] = await Promise.all([
      this.vectorStore.search(queryVector, {
        allowedDocTeams: request.allowedDocTeams,
        limit: retrievalTopK,
        latestOnly: true,
      }),
      this.metadataStore.searchLexical(request.query, {
        allowedDocTeams: request.allowedDocTeams,
        limit: retrievalTopK,
        latestOnly: true,
      }),
    ]);

    const fused = reciprocalRankFusion({
      semanticOrder: semanticHits.map((hit) => hit.chunkId),
      lexicalOrder: lexicalHits.map((hit) => hit.chunkId),
      k: rrfK,
    });

    const fusedTop = fused.slice(0, retrievalTopK);
    const rerankPool = fusedTop.slice(0, Math.max(rerankTopK, 1));

    const chunks = await this.metadataStore.getChunksByIds(
      rerankPool.map((item) => item.chunkId),
      {
        allowedDocTeams: request.allowedDocTeams,
        latestOnly: true,
      },
    );
    const authorized = filterAuthorizedChunks(
      chunks,
      request.allowedDocTeams,
      true,
    );
    const chunkById = new Map(authorized.map((chunk) => [chunk.chunkId, chunk]));

    const candidates = rerankPool
      .map((item) => {
        const chunk = chunkById.get(item.chunkId);
        if (!chunk) {
          return null;
        }
        return {
          chunkId: chunk.chunkId,
          content: chunk.content,
          score: item.score,
        };
      })
      .filter((candidate): candidate is NonNullable<typeof candidate> =>
        candidate !== null,
      );

    const reranked = enableRerank
      ? await this.reranker.rerank(request.query, candidates)
      : candidates;

    const channelByChunk = new Map(
      fusedTop.map((item) => [item.chunkId, item.channels]),
    );

    const hits: KnowledgeRetrievalHit[] = [];
    const seen = new Set<string>();

    for (const candidate of reranked) {
      if (seen.has(candidate.chunkId)) {
        continue;
      }
      const chunk = chunkById.get(candidate.chunkId);
      if (!chunk) {
        continue;
      }
      seen.add(candidate.chunkId);
      hits.push({
        chunkId: chunk.chunkId,
        content: chunk.content,
        body: chunk.body,
        citation: toChunkCitation(chunk),
        score: candidate.score,
        channels: channelByChunk.get(chunk.chunkId) ?? [],
      });
      if (hits.length >= rerankTopK) {
        break;
      }
    }

    return hits;
  }
}