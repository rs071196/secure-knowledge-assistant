import { describe, expect, it } from "vitest";

import type { SectionChunk } from "../ingestion/types.js";
import { SqliteMetadataStore } from "./sqlite-metadata-store.js";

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

describe("SqliteMetadataStore", () => {
  it("supports BM25 lexical search with ACL and latest-only filtering", async () => {
    const store = new SqliteMetadataStore(":memory:");
    const latestHr = makeSectionChunk({
      chunkId: "hr::2.0::leave",
      team: "hr",
      title: "Leave Policy",
      content: "annual leave entitlement for employees",
      isLatest: true,
    });
    const oldHr = makeSectionChunk({
      chunkId: "hr::1.0::leave",
      team: "hr",
      title: "Leave Policy Old",
      content: "annual leave entitlement legacy",
      version: "1.0",
      isLatest: false,
    });
    const finance = makeSectionChunk({
      chunkId: "finance::1.0::salary",
      team: "finance",
      title: "Salary Bands",
      content: "annual salary band ranges",
    });

    await store.upsertChunks([latestHr, oldHr, finance]);

    const hrHits = await store.searchLexical("annual leave", {
      allowedDocTeams: ["hr", "all"],
      limit: 10,
      latestOnly: true,
    });

    expect(hrHits.map((hit) => hit.chunkId)).toEqual([latestHr.chunkId]);

    const financeHits = await store.searchLexical("annual salary", {
      allowedDocTeams: ["finance", "all"],
      limit: 10,
    });
    expect(financeHits.map((hit) => hit.chunkId)).toEqual([finance.chunkId]);

    const hrRestricted = await store.searchLexical("annual salary", {
      allowedDocTeams: ["hr", "all"],
      limit: 10,
    });
    expect(hrRestricted).toHaveLength(0);

    store.close();
  });

  it("returns full records only for authorized ids", async () => {
    const store = new SqliteMetadataStore(":memory:");
    const chunk = makeSectionChunk({
      chunkId: "all::1.0::ethics",
      team: "all",
      content: "ethical conduct and compliance",
    });
    await store.upsertChunks([chunk]);

    const allowed = await store.getChunksByIds([chunk.chunkId], {
      allowedDocTeams: ["all"],
      latestOnly: true,
    });
    expect(allowed).toHaveLength(1);
    expect(allowed[0]?.content).toBe(chunk.content);

    const denied = await store.getChunksByIds([chunk.chunkId], {
      allowedDocTeams: ["finance"],
      latestOnly: true,
    });
    expect(denied).toHaveLength(0);

    store.close();
  });

  it("findLatestSection and listLatestDocumentSources honor latest-only catalog rows", async () => {
    const store = new SqliteMetadataStore(":memory:");
    const latestHr = makeSectionChunk({
      chunkId: "hr-leave::2.0::annual-leave",
      docId: "hr-leave",
      team: "hr",
      title: "Leave Policy",
      version: "2.0",
      sectionId: "annual-leave",
      content: "latest leave section",
      isLatest: true,
    });
    const oldHr = makeSectionChunk({
      chunkId: "hr-leave::1.0::annual-leave",
      docId: "hr-leave",
      team: "hr",
      title: "Leave Policy Old",
      version: "1.0",
      sectionId: "annual-leave",
      content: "old leave section",
      isLatest: false,
    });

    await store.upsertChunks([latestHr, oldHr]);

    const section = await store.findLatestSection("hr-leave", "annual-leave");
    expect(section?.content).toBe(latestHr.content);

    const sources = await store.listLatestDocumentSources();
    expect(sources).toHaveLength(1);
    expect(sources[0]?.title).toBe("Leave Policy");

    store.close();
  });
});