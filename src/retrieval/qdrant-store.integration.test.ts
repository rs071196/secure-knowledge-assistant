import { FakeEmbeddings } from "@langchain/core/utils/testing";
import { describe, expect, it } from "vitest";

import type { SectionChunk } from "../ingestion/types.js";
import { indexChunksInVectorStore } from "../ingestion/vector-index.js";
import { sectionChunkToPayload } from "./payload.js";
import { QdrantVectorStore } from "./qdrant-store.js";

const integrationEnabled = process.env.QDRANT_INTEGRATION === "1";

function makeChunk(
  overrides: Partial<SectionChunk> & Pick<SectionChunk, "chunkId" | "team" | "content">,
): SectionChunk {
  return {
    docId: "doc",
    title: "Title",
    date: "2024-01-01",
    version: "1.0",
    isLatest: true,
    sectionId: "section",
    sectionHeading: "Section",
    chapterHeading: null,
    level: 2,
    body: overrides.content,
    sourcePath: "/data/doc.md",
    sourceLineStart: 1,
    ...overrides,
  };
}

describe.runIf(integrationEnabled)("QdrantVectorStore integration", () => {
  const collectionName = `knowledge_chunks_test_${String(Date.now())}`;
  const url = process.env.QDRANT_URL ?? "http://127.0.0.1:6333";

  const embeddings = {
    modelName: "fake",
    embedDocuments: (texts: readonly string[]) =>
      new FakeEmbeddings({ dimensionality: 8 }).embedDocuments([...texts]),
    embedQuery: (text: string) =>
      new FakeEmbeddings({ dimensionality: 8 }).embedQuery(text),
    detectVectorSize: () => Promise.resolve(8),
  };

  it("upserts chunks and enforces team ACL filters server-side", async () => {
    const store = new QdrantVectorStore({ url, collectionName });

    try {
      await indexChunksInVectorStore(
        [
          makeChunk({
            chunkId: "finance-doc::1.0::salary",
            team: "finance",
            content: "finance salary bands",
            docId: "finance-doc",
          }),
          makeChunk({
            chunkId: "all-doc::1.0::handbook",
            team: "all",
            content: "general handbook",
            docId: "all-doc",
          }),
        ],
        embeddings,
        store,
        { pruneOrphans: true },
      );

      const queryVector = await embeddings.embedQuery("salary");
      const hrView = await store.search(queryVector, {
        allowedDocTeams: ["hr", "all"],
        limit: 10,
      });
      const financeView = await store.search(queryVector, {
        allowedDocTeams: ["finance", "all"],
        limit: 10,
      });

      expect(hrView.map((hit) => hit.payload.team).sort()).toEqual(["all"]);
      expect(financeView.map((hit) => hit.payload.team).sort()).toEqual([
        "all",
        "finance",
      ]);
    } finally {
      await store.dropCollection();
    }
  });

  it("prunes orphaned chunk ids after reindex", async () => {
    const store = new QdrantVectorStore({ url, collectionName: `${collectionName}_prune` });

    try {
      await store.ensureCollection({ vectorSize: 8 });
      await store.upsert([
        {
          chunkId: "obsolete::1.0::old",
          vector: [0, 0, 0, 0, 0, 0, 0, 1],
          payload: sectionChunkToPayload(
            makeChunk({
              chunkId: "obsolete::1.0::old",
              team: "all",
              content: "old chunk",
              docId: "obsolete",
            }),
          ),
        },
      ]);

      const removed = await store.pruneOrphans(
        new Set(["current::1.0::new"]),
      );
      expect(removed).toBe(1);
    } finally {
      await store.dropCollection();
    }
  });
});