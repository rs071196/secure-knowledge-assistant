/* eslint-disable @typescript-eslint/require-await */
import { describe, expect, it } from "vitest";

import { buildPrincipal } from "../auth/acl.js";
import type { SectionChunk } from "../ingestion/types.js";
import type { ChunkVectorPayload, VectorSearchHit } from "../retrieval/types.js";
import type { StoredChunkRecord } from "../retrieval/metadata-store.js";
import type { EmbeddingService } from "../retrieval/embeddings.js";
import type { MetadataStore } from "../retrieval/metadata-store.js";
import type { VectorStore } from "../retrieval/vector-store.js";
import { HybridKnowledgeRetrievalService } from "../retrieval/knowledge-retrieval.js";
import { SqliteMetadataStore } from "../retrieval/sqlite-metadata-store.js";
import { KnowledgeNotFoundError } from "./errors.js";
import { DefaultKnowledgeService } from "./knowledge-service.js";

function makeSectionChunk(
  overrides: Partial<SectionChunk> & Pick<SectionChunk, "chunkId" | "team" | "content">,
): SectionChunk {
  return {
    docId: "doc",
    title: "Title",
    date: "2024-01-01",
    version: "1.0",
    isLatest: true,
    sectionId: "section",
    sectionHeading: "Heading",
    chapterHeading: null,
    level: 2,
    body: "body",
    sourcePath: "/data/doc.md",
    sourceLineStart: 1,
    ...overrides,
  };
}

function makeChunk(
  overrides: Partial<StoredChunkRecord> & Pick<StoredChunkRecord, "chunkId" | "team">,
): StoredChunkRecord {
  return {
    docId: "doc",
    title: "Title",
    version: "1.0",
    date: "2024-01-01",
    isLatest: true,
    sectionId: "section",
    sectionHeading: "Heading",
    chapterHeading: null,
    level: 2,
    sourcePath: "/data/doc.md",
    sourceLineStart: 1,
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

function buildRetriever(options: {
  vectorHits: VectorSearchHit[];
  lexicalHits: { chunkId: string }[];
  chunkCatalog: StoredChunkRecord[];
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
      options.lexicalHits.map((hit) => ({ chunkId: hit.chunkId, score: 1 })),
    getChunksByIds: async (chunkIds, filterOptions) =>
      options.chunkCatalog.filter(
        (chunk) =>
          chunkIds.includes(chunk.chunkId) &&
          filterOptions.allowedDocTeams.includes(chunk.team) &&
          (filterOptions.latestOnly === false || chunk.isLatest),
      ),
    findLatestSection: async () => null,
    listLatestDocumentSources: async () => [],
  };

  const embeddings: EmbeddingService = {
    embedQuery: async () => [0.1, 0.2],
    embedDocuments: async () => [],
  };

  return new HybridKnowledgeRetrievalService({
    vectorStore,
    embeddings,
    metadataStore,
    reranker: {
      rerank: async (_query, candidates) => candidates,
    },
    defaults: {
      retrievalTopK: 5,
      rerankTopK: 3,
      rrfK: 60,
      enableRerank: false,
    },
  });
}

describe("DefaultKnowledgeService security", () => {
  const hrChunk = makeChunk({
    chunkId: "hr-leave::2.0::annual-leave",
    docId: "hr-leave",
    team: "hr",
    title: "Leave Policy",
    sectionId: "annual-leave",
    sectionHeading: "Annual Leave",
    content: "HR annual leave rules",
    body: "annual leave rules",
  });
  const financeChunk = makeChunk({
    chunkId: "finance-salary::1.0::bands",
    docId: "finance-salary",
    team: "finance",
    title: "Salary Bands",
    sectionId: "bands",
    content: "restricted salary content",
    body: "salary content",
  });
  const allChunk = makeChunk({
    chunkId: "handbook::1.0::ethics",
    docId: "handbook",
    team: "all",
    title: "Code of Conduct",
    sectionId: "ethics",
    content: "be ethical",
    body: "be ethical",
  });

  it("search_knowledge omits finance chunks for HR principals (cross-team)", async () => {
    const retriever = buildRetriever({
      vectorHits: [
        {
          chunkId: financeChunk.chunkId,
          score: 0.99,
          payload: makePayload(financeChunk),
        },
        { chunkId: hrChunk.chunkId, score: 0.5, payload: makePayload(hrChunk) },
      ],
      lexicalHits: [{ chunkId: financeChunk.chunkId }],
      chunkCatalog: [financeChunk, hrChunk],
    });

    const service = new DefaultKnowledgeService({
      retriever,
      metadataStore: new SqliteMetadataStore(":memory:"),
    });

    const results = await service.searchKnowledge(
      buildPrincipal("hr", "hr"),
      "salary bands",
    );

    expect(results.some((item) => item.citation.title === "Salary Bands")).toBe(
      false,
    );
    expect(results.every((item) => !("chunkId" in item.citation))).toBe(true);
    expect(results.map((item) => item.citation.title)).toEqual(["Leave Policy"]);
  });

  it("get_document_section returns indistinguishable not-found for restricted vs fake ids", async () => {
    const store = new SqliteMetadataStore(":memory:");
    await store.upsertChunks([
      makeSectionChunk({
        chunkId: hrChunk.chunkId,
        docId: hrChunk.docId,
        team: "hr",
        title: hrChunk.title,
        sectionId: hrChunk.sectionId,
        sectionHeading: hrChunk.sectionHeading,
        content: hrChunk.content,
        body: hrChunk.body,
      }),
    ]);

    const service = new DefaultKnowledgeService({
      retriever: buildRetriever({
        vectorHits: [],
        lexicalHits: [],
        chunkCatalog: [],
      }),
      metadataStore: store,
      options: { sectionLookupMinMs: 25 },
    });

    const general = buildPrincipal("general", "general");

    const restricted = async () =>
      service.getDocumentSection(general, hrChunk.docId, hrChunk.sectionId);
    const missingDoc = async () =>
      service.getDocumentSection(general, "does-not-exist", hrChunk.sectionId);
    const missingSection = async () =>
      service.getDocumentSection(general, hrChunk.docId, "missing-section");

    await expect(restricted()).rejects.toMatchObject({
      name: "KnowledgeNotFoundError",
      message: "Not found",
      statusCode: 404,
    });
    await expect(missingDoc()).rejects.toMatchObject({
      name: "KnowledgeNotFoundError",
      message: "Not found",
      statusCode: 404,
    });
    await expect(missingSection()).rejects.toMatchObject({
      name: "KnowledgeNotFoundError",
      message: "Not found",
      statusCode: 404,
    });

    const durations = await Promise.all([
      (async () => {
        const start = Date.now();
        await restricted().catch((error: unknown) => {
          expect(error).toBeInstanceOf(KnowledgeNotFoundError);
        });
        return Date.now() - start;
      })(),
      (async () => {
        const start = Date.now();
        await missingDoc().catch((error: unknown) => {
          expect(error).toBeInstanceOf(KnowledgeNotFoundError);
        });
        return Date.now() - start;
      })(),
    ]);

    for (const elapsed of durations) {
      expect(elapsed).toBeGreaterThanOrEqual(20);
    }

    store.close();
  });

  it("get_document_section returns authorized sections without chunk ids", async () => {
    const store = new SqliteMetadataStore(":memory:");
    await store.upsertChunks([
      makeSectionChunk({
        chunkId: allChunk.chunkId,
        docId: allChunk.docId,
        team: "all",
        title: allChunk.title,
        sectionId: allChunk.sectionId,
        content: allChunk.content,
        body: allChunk.body,
      }),
    ]);

    const service = new DefaultKnowledgeService({
      retriever: buildRetriever({
        vectorHits: [],
        lexicalHits: [],
        chunkCatalog: [],
      }),
      metadataStore: store,
    });

    const section = await service.getDocumentSection(
      buildPrincipal("general", "general"),
      allChunk.docId,
      allChunk.sectionId,
    );

    expect(section.body).toBe("be ethical");
    expect(section.citation.docId).toBe(allChunk.docId);
    expect("chunkId" in section.citation).toBe(false);

    store.close();
  });

  it("list_sources returns only authorized latest titles per team", async () => {
    const store = new SqliteMetadataStore(":memory:");
    await store.upsertChunks([
      makeSectionChunk({
        chunkId: "all::1.0::intro",
        docId: "handbook",
        team: "all",
        title: "Employee Handbook",
        content: "welcome",
      }),
      makeSectionChunk({
        chunkId: "hr::2.0::leave",
        docId: "hr-leave",
        team: "hr",
        title: "Leave Policy",
        version: "2.0",
        content: "latest leave",
      }),
      makeSectionChunk({
        chunkId: "hr::1.0::leave",
        docId: "hr-leave",
        team: "hr",
        title: "Leave Policy (old)",
        version: "1.0",
        isLatest: false,
        content: "old leave",
      }),
      makeSectionChunk({
        chunkId: "finance::1.0::pay",
        docId: "finance-pay",
        team: "finance",
        title: "Salary Bands",
        content: "pay ranges",
      }),
    ]);

    const service = new DefaultKnowledgeService({
      retriever: buildRetriever({
        vectorHits: [],
        lexicalHits: [],
        chunkCatalog: [],
      }),
      metadataStore: store,
    });

    const generalTitles = (await service.listSources(buildPrincipal("general", "general")))
      .map((source) => source.title)
      .sort();
    expect(generalTitles).toEqual(["Employee Handbook"]);

    const hrTitles = (await service.listSources(buildPrincipal("hr", "hr")))
      .map((source) => source.title)
      .sort();
    expect(hrTitles).toEqual(["Employee Handbook", "Leave Policy"]);
    expect(hrTitles).not.toContain("Leave Policy (old)");
    expect(hrTitles).not.toContain("Salary Bands");

    const financeTitles = (
      await service.listSources(buildPrincipal("finance", "finance"))
    )
      .map((source) => source.title)
      .sort();
    expect(financeTitles).toEqual(["Employee Handbook", "Salary Bands"]);
    expect(financeTitles).not.toContain("Leave Policy");

    store.close();
  });

  it("search_knowledge strips internal chunk ids from user-visible results", async () => {
    const retriever = buildRetriever({
      vectorHits: [
        { chunkId: allChunk.chunkId, score: 0.9, payload: makePayload(allChunk) },
      ],
      lexicalHits: [{ chunkId: allChunk.chunkId }],
      chunkCatalog: [allChunk],
    });

    const service = new DefaultKnowledgeService({
      retriever,
      metadataStore: new SqliteMetadataStore(":memory:"),
    });

    const results = await service.searchKnowledge(
      buildPrincipal("general", "general"),
      "ethics",
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.citation.docId).toBe("handbook");
    expect("chunkId" in (results[0] ?? {})).toBe(false);
    expect("chunkId" in results[0]!.citation).toBe(false);
  });
});