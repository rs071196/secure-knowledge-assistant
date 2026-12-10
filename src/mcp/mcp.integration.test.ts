/* eslint-disable @typescript-eslint/require-await */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createInMemoryAuditService } from "../audit/logger.js";
import { ApiKeyStore } from "../auth/key-store.js";
import type { Env } from "../config/env.js";
import { DefaultKnowledgeService } from "../knowledge/knowledge-service.js";
import type { SectionChunk } from "../ingestion/types.js";
import { SqliteMetadataStore } from "../retrieval/sqlite-metadata-store.js";
import type { MetadataStore, StoredChunkRecord } from "../retrieval/metadata-store.js";
import type { VectorStore } from "../retrieval/vector-store.js";
import type { ChunkVectorPayload, VectorSearchHit } from "../retrieval/types.js";
import { HybridKnowledgeRetrievalService } from "../retrieval/knowledge-retrieval.js";
import { buildTestEnv, testApiKeys } from "../api/test-env.js";
import { MCP_NOT_FOUND_MESSAGE } from "./responses.js";
import { startMcpHttpServer, type McpHttpServer } from "./http-server.js";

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
    body: overrides.content,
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

const allChunk = makeChunk({
  chunkId: "all::1.0::ethics",
  docId: "handbook",
  team: "all",
  title: "Employee Handbook",
  sectionId: "ethics",
  sectionHeading: "Code of Conduct",
  body: "be ethical",
  content: "be ethical",
});

const hrChunk = makeChunk({
  chunkId: "hr::2.0::leave",
  docId: "hr-leave",
  team: "hr",
  title: "Leave Policy",
  version: "2.0",
  sectionId: "annual",
  sectionHeading: "Annual Leave",
  body: "20 days leave",
  content: "20 days leave",
});

function buildTestKnowledgeService(store: SqliteMetadataStore): DefaultKnowledgeService {
  const vectorStore: VectorStore = {
    collectionName: "test",
    healthCheck: async () => ({ ok: true, collection: "test" }),
    ensureCollection: async () => undefined,
    upsert: async () => undefined,
    search: async () =>
      [
        { chunkId: allChunk.chunkId, score: 0.8, payload: makePayload(allChunk) },
      ] satisfies VectorSearchHit[],
    pruneOrphans: async () => 0,
  };

  const metadataStore: MetadataStore = {
    upsertChunks: async (chunks) => store.upsertChunks(chunks),
    pruneOrphans: async () => store.pruneOrphans(),
    searchLexical: async () => [{ chunkId: allChunk.chunkId, score: 1 }],
    getChunksByIds: async (chunkIds, filterOptions) => {
      const rows = await store.getChunksByIds(chunkIds, filterOptions);
      return rows;
    },
    findLatestSection: async (docId, sectionId) =>
      store.findLatestSection(docId, sectionId),
    listLatestDocumentSources: async () => store.listLatestDocumentSources(),
  };

  const retriever = new HybridKnowledgeRetrievalService({
    vectorStore,
    embeddings: {
      embedQuery: async () => [0.2],
      embedDocuments: async () => [],
    },
    metadataStore,
    reranker: { rerank: async (_query, candidates) => candidates },
    defaults: {
      retrievalTopK: 5,
      rerankTopK: 3,
      rrfK: 60,
      enableRerank: false,
    },
  });

  return new DefaultKnowledgeService({ retriever, metadataStore: store });
}

async function connectMcpClient(
  url: URL,
  apiKey: string | undefined,
): Promise<Client> {
  const client = new Client({ name: "mcp-test-client", version: "1.0.0" });
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers },
  });
  await client.connect(transport);
  return client;
}

function parseToolJson(result: { content: Array<{ type: string; text?: string }> }): unknown {
  const text = result.content.find((entry) => entry.type === "text")?.text;
  expect(text).toBeTruthy();
  return JSON.parse(text ?? "{}") as unknown;
}

describe("MCP Streamable HTTP integration", () => {
  let mcp: McpHttpServer;
  let env: Env;
  let audit: ReturnType<typeof createInMemoryAuditService>;
  let sqlite: SqliteMetadataStore;

  beforeAll(async () => {
    audit = createInMemoryAuditService();
    sqlite = new SqliteMetadataStore(":memory:");
    await sqlite.upsertChunks([
      makeSectionChunk({
        chunkId: allChunk.chunkId,
        docId: allChunk.docId,
        team: "all",
        title: allChunk.title,
        sectionId: allChunk.sectionId,
        sectionHeading: allChunk.sectionHeading,
        content: allChunk.content,
        body: allChunk.body,
      }),
      makeSectionChunk({
        chunkId: hrChunk.chunkId,
        docId: hrChunk.docId,
        team: "hr",
        title: hrChunk.title,
        version: hrChunk.version,
        sectionId: hrChunk.sectionId,
        sectionHeading: hrChunk.sectionHeading,
        content: hrChunk.content,
        body: hrChunk.body,
      }),
    ]);

    env = buildTestEnv({ MCP_PORT: 0 });
    mcp = await startMcpHttpServer({
      env,
      keyStore: ApiKeyStore.fromEnv(buildTestEnv()),
      knowledgeService: buildTestKnowledgeService(sqlite),
      auditLogger: audit,
    });
  });

  afterAll(async () => {
    await mcp.close();
    sqlite.close();
  });

  it("returns HTTP 401 without an API key", async () => {
    const response = await fetch(mcp.url, { method: "POST", body: "{}" });
    expect(response.status).toBe(401);
  });

  it("returns HTTP 401 for an invalid API key", async () => {
    const response = await fetch(mcp.url, {
      method: "POST",
      headers: { "x-api-key": "totally-invalid" },
      body: "{}",
    });
    expect(response.status).toBe(401);
  });

  it("lists only authorized sources for the authenticated team", async () => {
    const client = await connectMcpClient(mcp.url, testApiKeys.HR_API_KEY);
    const result = await client.callTool({ name: "list_sources", arguments: {} });
    const payload = parseToolJson(result) as { sources: Array<{ title: string }> };
    const titles = payload.sources.map((source) => source.title).sort();
    expect(titles).toEqual(["Employee Handbook", "Leave Policy"]);

    const generalClient = await connectMcpClient(mcp.url, testApiKeys.GENERAL_API_KEY);
    const generalResult = await generalClient.callTool({
      name: "list_sources",
      arguments: {},
    });
    const generalPayload = parseToolJson(generalResult) as {
      sources: Array<{ title: string }>;
    };
    expect(generalPayload.sources.map((source) => source.title)).toEqual([
      "Employee Handbook",
    ]);
  });

  it("searches knowledge without exposing cross-team chunks", async () => {
    const client = await connectMcpClient(mcp.url, testApiKeys.GENERAL_API_KEY);
    const result = await client.callTool({
      name: "search_knowledge",
      arguments: { query: "leave policy" },
    });
    const payload = parseToolJson(result) as {
      results: Array<{ citation: { title: string }; body: string }>;
    };
    const titles = payload.results.map((row) => row.citation.title);
    expect(titles).not.toContain("Leave Policy");
  });

  it("returns generic not found for restricted document sections", async () => {
    const client = await connectMcpClient(mcp.url, testApiKeys.FINANCE_API_KEY);
    const restricted = await client.callTool({
      name: "get_document_section",
      arguments: { doc_id: hrChunk.docId, section_id: hrChunk.sectionId },
    });
    expect(restricted.isError).toBe(true);
    const restrictedPayload = parseToolJson(restricted) as { error: string };
    expect(restrictedPayload.error).toBe(MCP_NOT_FOUND_MESSAGE);

    const missing = await client.callTool({
      name: "get_document_section",
      arguments: { doc_id: "does-not-exist", section_id: "missing" },
    });
    expect(missing.isError).toBe(true);
    const missingPayload = parseToolJson(missing) as { error: string };
    expect(missingPayload.error).toBe(MCP_NOT_FOUND_MESSAGE);
    expect(missingPayload.error).toBe(restrictedPayload.error);
  });

  it("writes audit entries without raw API keys", async () => {
    const before = audit.records.length;
    const client = await connectMcpClient(mcp.url, testApiKeys.HR_API_KEY);
    await client.callTool({
      name: "search_knowledge",
      arguments: { query: "code of conduct" },
    });
    expect(audit.records.length).toBeGreaterThan(before);
    const latest = audit.records.at(-1);
    expect(latest?.endpoint).toBe("search_knowledge");
    expect(latest?.correlationId.length).toBeGreaterThan(0);
    expect(latest?.team).toBe("hr");
    expect(JSON.stringify(latest)).not.toContain(testApiKeys.HR_API_KEY);
  });
});