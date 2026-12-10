import { describe, expect, it } from "vitest";

import type { SectionChunk } from "../ingestion/types.js";
import { sectionChunkToPayload } from "./payload.js";

const sampleChunk: SectionChunk = {
  chunkId: "hr-leave-policy::2.0::annual-leave",
  docId: "hr-leave-policy",
  title: "Leave Policy",
  team: "hr",
  date: "2024-01-15",
  version: "2.0",
  isLatest: true,
  sectionId: "annual-leave",
  sectionHeading: "Annual Leave",
  chapterHeading: "Leave Types",
  level: 3,
  content: "Document: Leave Policy | Chapter: Leave Types | Section: Annual Leave\n\nbody",
  body: "body",
  sourcePath: "/data/hr_leave_policy_v2.md",
  sourceLineStart: 42,
};

describe("sectionChunkToPayload", () => {
  it("maps chunk metadata to Qdrant payload fields", () => {
    expect(sectionChunkToPayload(sampleChunk)).toEqual({
      chunk_id: sampleChunk.chunkId,
      doc_id: sampleChunk.docId,
      title: sampleChunk.title,
      team: sampleChunk.team,
      version: sampleChunk.version,
      date: sampleChunk.date,
      is_latest: true,
      section_id: sampleChunk.sectionId,
      section_heading: sampleChunk.sectionHeading,
      chapter_heading: sampleChunk.chapterHeading,
      source_path: sampleChunk.sourcePath,
      source_line_start: 42,
      level: 3,
    });
  });
});