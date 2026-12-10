/* eslint-disable @typescript-eslint/require-await */
import { describe, expect, it, vi } from "vitest";

import type { ChunkVectorPayload, VectorSearchHit } from "./types.js";
import type { StoredChunkRecord } from "./metadata-store.js";
import type { MetadataStore } from "./metadata-store.js";
import type { EmbeddingService } from "./embeddings.js";
import type { VectorStore } from "./vector-store.js";
import { HybridKnowledgeRetrievalService } from "./knowledge-retrieval.js";
import type { Reranker } from "./rerank.js";

function makeChunk(
  overrides: Partial<StoredChunkRecord> & Pick<StoredChunkRecord, "chunkId" | "team">,
): StoredChunkRecord {
  return {
    docId: "doc",
    title: "Handbook",
    version: "1.0",
    date: "2024-01-01",
    isLatest: true,
    sectionId: "section",
    sectionHeading: "Section",
    chapterHeading: null,
    level: 2,
    sourcePath: "/data/doc.md",
    sourceLineStart: 10,
    content: "content",
    body: "body",
    ...overrides,
  };
}

function makePayload(chunk: StoredChunkRecord): ChunkVectorPayload {
  return {
    chunk_id: chunk.chunkId,
    doc_id: chunk.docId,
    title: chunk.title,
    team: chunk.team,
    version: chunk.version,
    date: chunk.date,
    is_latest: chunk.isLatest,
    section_id: chunk.sectionId,
    section_heading: chunk.sectionHeading,
    chapter_heading: chunk.chapterHeading,
    source_path: chunk.sourcePath,
    source_line_start: chunk.sourceLineStart,
    level: chunk.level,
  };
}

describe("HybridKnowledgeRetrievalService", () => {
  const hrChunk = makeChunk({
    chunkId: "hr::1.0::leave",
    team: "hr",
    title: "Leave Policy",
    sectionHeading: "Annual Leave",
    content: "HR annual leave rules",
    body: "annual leave rules",
  });
  const financeChunk = makeChunk({
    chunkId: "finance::1.0::salary",
    docId: "finance-salary",
    team: "finance",
    title: "Salary Bands",
    sectionHeading: "Bands",
    content: "restricted salary content",
    body: "salary content",
  });
  const allChunk = makeChunk({
    chunkId: "all::1.0::code",
    team: "all",
    title: "Code of Conduct",
    sectionHeading: "Ethics",
    content: "be ethical",
    body: "be ethical",
  });
  const outdatedChunk = makeChunk({
    chunkId: "hr::0.9::leave",
    team: "hr",
    isLatest: false,
    content: "old leave policy",
    body: "old",
  });

  const chunkCatalog = [hrChunk, financeChunk, allChunk, outdatedChunk];

  function buildService(options: {
    vectorHits: VectorSearchHit[];
    lexicalHits: { chunkId: string }[];
    reranker?: Reranker;
  }): HybridKnowledgeRetrievalService {
    const vectorStore: VectorStore = {
      collectionName: "test",
      healthCheck: async () => ({ ok: true, collection: "test" }),
      ensureCollection: async () => undefined,
      upsert: async () => undefined,
      search: async () => options.vectorHits,
      pruneOrphans: async () => 0,
    };

    const metadataStore: MetadataStore = {
      upsertChunks: async () => undefined,
      pruneOrphans: async () => 0,
      searchLexical: async () =>
        options.lexicalHits.map((hit, index) => ({
          chunkId: hit.chunkId,
          score: index,
        })),
      getChunksByIds: async (chunkIds, filterOptions) => {
        const allowed = new Set(filterOptions.allowedDocTeams);
        const latestOnly = filterOptions.latestOnly ?? true;
        return chunkCatalog.filter(
          (chunk) =>
            chunkIds.includes(chunk.chunkId) &&
            allowed.has(chunk.team) &&
            (!latestOnly || chunk.isLatest),
        );
      },
      findLatestSection: async () => null,
      listLatestDocumentSources: async () => [],
    };

    const embeddings: EmbeddingService = {
      modelName: "fake",
      embedDocuments: async () => [],
      embedQuery: async () => [0.1, 0.2],
      detectVectorSize: async () => 2,
    };

    const reranker: Reranker = options.reranker ?? {
      rerank: async (_query, candidates) => [...candidates].reverse(),
    };

    return new HybridKnowledgeRetrievalService({
      vectorStore,
      embeddings,
      metadataStore,
      reranker,
      defaults: {
        retrievalTopK: 10,
        rerankTopK: 5,
        rrfK: 60,
        enableRerank: true,
      },
    });
  }

  it("fuses semantic and lexical rankings with RRF channels", async () => {
    const service = buildService({
      vectorHits: [
        { chunkId: hrChunk.chunkId, score: 0.9, payload: makePayload(hrChunk) },
        { chunkId: allChunk.chunkId, score: 0.8, payload: makePayload(allChunk) },
      ],
      lexicalHits: [{ chunkId: allChunk.chunkId }, { chunkId: hrChunk.chunkId }],
    });

    const hits = await service.search(
      { query: "annual leave ethics", allowedDocTeams: ["hr", "all"] },
      { enableRerank: false },
    );

    expect(hits.map((hit) => hit.chunkId)).toEqual([
      allChunk.chunkId,
      hrChunk.chunkId,
    ]);
    expect(hits[0]?.channels).toEqual(["lexical", "semantic"]);
  });

  it("does not expose finance chunks to HR principals", async () => {
    const service = buildService({
      vectorHits: [
        {
          chunkId: financeChunk.chunkId,
          score: 0.99,
          payload: makePayload(financeChunk),
        },
        { chunkId: hrChunk.chunkId, score: 0.5, payload: makePayload(hrChunk) },
      ],
      lexicalHits: [{ chunkId: financeChunk.chunkId }],
    });

    const hits = await service.search(
      { query: "salary leave", allowedDocTeams: ["hr", "all"] },
      { enableRerank: false },
    );

    expect(hits.every((hit) => hit.citation.title !== "Salary Bands")).toBe(true);
    expect(hits.every((hit) => hit.content !== financeChunk.content)).toBe(true);
    expect(hits.some((hit) => hit.chunkId === financeChunk.chunkId)).toBe(false);
    expect(hits.map((hit) => hit.chunkId)).toEqual([hrChunk.chunkId]);
  });

  it("excludes non-latest chunks from results", async () => {
    const service = buildService({
      vectorHits: [
        {
          chunkId: outdatedChunk.chunkId,
          score: 0.95,
          payload: makePayload(outdatedChunk),
        },
        { chunkId: hrChunk.chunkId, score: 0.7, payload: makePayload(hrChunk) },
      ],
      lexicalHits: [{ chunkId: outdatedChunk.chunkId }],
    });

    const hits = await service.search(
      { query: "leave", allowedDocTeams: ["hr", "all"] },
      { enableRerank: false },
    );

    expect(hits.map((hit) => hit.chunkId)).toEqual([hrChunk.chunkId]);
  });

  it("returns citation metadata and content for authorized chunks", async () => {
    const service = buildService({
      vectorHits: [
        { chunkId: hrChunk.chunkId, score: 0.9, payload: makePayload(hrChunk) },
      ],
      lexicalHits: [],
    });

    const hits = await service.search(
      { query: "annual leave",
        allowedDocTeams: ["hr", "all"] },
      { enableRerank: false, rerankTopK: 1 },
    );

    expect(hits).toHaveLength(1);
    expect(hits[0]?.content).toBe(hrChunk.content);
    expect(hits[0]?.citation).toEqual({
      chunkId: hrChunk.chunkId,
      docId: hrChunk.docId,
      title: hrChunk.title,
      version: hrChunk.version,
      date: hrChunk.date,
      sectionId: hrChunk.sectionId,
      sectionHeading: hrChunk.sectionHeading,
      chapterHeading: hrChunk.chapterHeading,
      sourcePath: hrChunk.sourcePath,
      sourceLineStart: hrChunk.sourceLineStart,
      level: hrChunk.level,
    });
  });

  it("deduplicates chunk ids and applies optional reranking", async () => {
    const rerank = vi.fn(async (_query, candidates: { chunkId: string }[]) => [
      ...candidates,
    ]);
    const service = buildService({
      vectorHits: [
        { chunkId: hrChunk.chunkId, score: 0.9, payload: makePayload(hrChunk) },
        { chunkId: allChunk.chunkId, score: 0.8, payload: makePayload(allChunk) },
      ],
      lexicalHits: [{ chunkId: hrChunk.chunkId }, { chunkId: hrChunk.chunkId }],
      reranker: { rerank },
    });

    const hits = await service.search(
      { query: "annual leave", allowedDocTeams: ["hr", "all"] },
      { rerankTopK: 2 },
    );

    expect(rerank).toHaveBeenCalledOnce();
    expect(new Set(hits.map((hit) => hit.chunkId)).size).toBe(hits.length);
  });
});