import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ChunkMode } from "../../src/config/env.js";
import { ingestCorpus } from "../../src/ingestion/pipeline.js";
import {
  defaultEvalRetrievalSettings,
  type EvalRetrievalSettings,
} from "./retrieval-settings.js";
import type { SectionChunk } from "../../src/ingestion/types.js";
import {
  DefaultKnowledgeService,
  type KnowledgeService,
} from "../../src/knowledge/knowledge-service.js";
import {
  type KnowledgeRetrievalHit,
  type KnowledgeRetrievalRequest,
  type KnowledgeRetrievalOptions,
  type KnowledgeRetriever,
} from "../../src/retrieval/knowledge-retrieval.js";
import {
  filterAuthorizedChunks,
  toChunkCitation,
} from "../../src/retrieval/citations.js";
import { reciprocalRankFusion } from "../../src/retrieval/rrf.js";
import { SqliteMetadataStore } from "../../src/retrieval/sqlite-metadata-store.js";
import type { StoredChunkRecord } from "../../src/retrieval/metadata-store.js";
import type { CitationSpec } from "./types.js";

const repoRoot = path.resolve(
  fileURLToPath(new URL("../..", import.meta.url)),
);

function sectionChunkToStored(chunk: SectionChunk): StoredChunkRecord {
  return {
    chunkId: chunk.chunkId,
    docId: chunk.docId,
    title: chunk.title,
    team: chunk.team,
    version: chunk.version,
    date: chunk.date,
    isLatest: chunk.isLatest,
    sectionId: chunk.sectionId,
    sectionHeading: chunk.sectionHeading,
    chapterHeading: chunk.chapterHeading,
    level: chunk.level,
    sourcePath: chunk.sourcePath,
    sourceLineStart: chunk.sourceLineStart,
    content: chunk.content,
    body: chunk.body,
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 2);
}

function keywordRank(
  query: string,
  chunks: readonly StoredChunkRecord[],
): string[] {
  const queryTokens = new Set(tokenize(query));
  const scored = chunks
    .map((chunk) => {
      const haystack = `${chunk.title} ${chunk.sectionHeading} ${chunk.body} ${chunk.content}`;
      let score = 0;
      for (const token of tokenize(haystack)) {
        if (queryTokens.has(token)) {
          score += 1;
        }
      }
      return { chunkId: chunk.chunkId, score };
    })
    .filter((row) => row.score > 0)
    .sort((left, right) => right.score - left.score);
  return scored.map((row) => row.chunkId);
}

class DeterministicEvalRetriever implements KnowledgeRetriever {
  constructor(
    private readonly metadataStore: SqliteMetadataStore,
    private readonly latestChunks: readonly StoredChunkRecord[],
    private readonly defaults: { retrievalTopK: number; rrfK: number },
  ) {}

  async search(
    request: KnowledgeRetrievalRequest,
    options: KnowledgeRetrievalOptions = {},
  ): Promise<KnowledgeRetrievalHit[]> {
    const retrievalTopK = options.retrievalTopK ?? this.defaults.retrievalTopK;
    const rrfK = options.rrfK ?? this.defaults.rrfK;

    const lexicalHits = await this.metadataStore.searchLexical(request.query, {
      allowedDocTeams: request.allowedDocTeams,
      limit: retrievalTopK,
      latestOnly: true,
    });

    const allowedLatest = this.latestChunks.filter((chunk) =>
      request.allowedDocTeams.includes(chunk.team),
    );
    const keywordOrder = keywordRank(request.query, allowedLatest).slice(
      0,
      retrievalTopK,
    );

    const fused = reciprocalRankFusion({
      semanticOrder: keywordOrder,
      lexicalOrder: lexicalHits.map((hit) => hit.chunkId),
      k: rrfK,
    });

    const chunkIds = fused.slice(0, retrievalTopK).map((entry) => entry.chunkId);
    const records = await this.metadataStore.getChunksByIds(chunkIds, {
      allowedDocTeams: request.allowedDocTeams,
      latestOnly: true,
    });
    const authorized = filterAuthorizedChunks(records, request.allowedDocTeams);

    return fused
      .slice(0, retrievalTopK)
      .map((entry) => {
        const chunk = authorized.find((row) => row.chunkId === entry.chunkId);
        if (!chunk) {
          return null;
        }
        return {
          chunkId: chunk.chunkId,
          content: chunk.content,
          body: chunk.body,
          citation: toChunkCitation(chunk),
          score: entry.score,
          channels: entry.channels,
        } satisfies KnowledgeRetrievalHit;
      })
      .filter((row): row is KnowledgeRetrievalHit => row !== null);
  }
}

export interface EvalCorpusStack {
  knowledgeService: KnowledgeService;
  metadataStore: SqliteMetadataStore;
  chunkMode: ChunkMode;
  retrievalSettings: EvalRetrievalSettings;
  chunkIdForCitation(spec: CitationSpec): string | undefined;
  close(): void;
}

export interface EvalCorpusStackOptions {
  corpusDir?: string;
  chunkMode?: ChunkMode;
  retrieval?: EvalRetrievalSettings;
  /** Minimum latency for indistinguishable section lookups (security tests). */
  sectionLookupMinMs?: number;
}

export async function buildEvalCorpusStack(
  options: EvalCorpusStackOptions = {},
): Promise<EvalCorpusStack> {
  const corpusDir =
    options.corpusDir ?? path.join(repoRoot, "data", "sample_docs");
  const chunkMode = options.chunkMode ?? "subsection";
  const retrieval = options.retrieval ?? defaultEvalRetrievalSettings();
  const ingested = await ingestCorpus({ corpusDir, chunkMode });
  const latestChunks = ingested.chunks
    .filter((chunk) => chunk.isLatest)
    .map(sectionChunkToStored);

  const sqlite = new SqliteMetadataStore(":memory:");
  await sqlite.upsertChunks(
    ingested.chunks
      .filter((chunk) => chunk.isLatest)
      .map((chunk) => ({ ...chunk })),
  );

  const retriever = new DeterministicEvalRetriever(sqlite, latestChunks, {
    retrievalTopK: retrieval.retrievalTopK,
    rrfK: retrieval.rrfK,
  });

  const knowledgeService = new DefaultKnowledgeService({
    retriever,
    metadataStore: sqlite,
    options: { sectionLookupMinMs: options.sectionLookupMinMs ?? 0 },
  });

  const chunkIndex = new Map<string, string>();
  for (const chunk of latestChunks) {
    chunkIndex.set(`${chunk.docId}::${chunk.sectionId}`, chunk.chunkId);
  }

  return {
    knowledgeService,
    metadataStore: sqlite,
    chunkMode,
    retrievalSettings: retrieval,
    chunkIdForCitation(spec: CitationSpec): string | undefined {
      return chunkIndex.get(`${spec.docId}::${spec.sectionId}`);
    },
    close(): void {
      sqlite.close();
    },
  };
}

export async function searchTopChunkIds(
  knowledgeService: KnowledgeService,
  principal: Parameters<KnowledgeService["searchKnowledge"]>[0],
  query: string,
  limit = 5,
  retrieval?: Pick<EvalRetrievalSettings, "rerankTopK" | "enableRerank">,
): Promise<{ chunkIds: string[]; sectionKeys: string[] }> {
  const hits = await knowledgeService.searchKnowledge(principal, query, {
    retrievalTopK: limit,
    rerankTopK: retrieval?.rerankTopK ?? limit,
    enableRerank: retrieval?.enableRerank ?? false,
  });
  const top = hits.slice(0, limit);
  return {
    chunkIds: top.map((hit) => `${hit.citation.docId}::${hit.citation.sectionId}`),
    sectionKeys: top.map(
      (hit) => `${hit.citation.docId}::${hit.citation.sectionId}`,
    ),
  };
}