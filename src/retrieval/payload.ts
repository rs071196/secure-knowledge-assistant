import type { SectionChunk } from "../ingestion/types.js";
import type { ChunkVectorPayload } from "./types.js";

export function sectionChunkToPayload(chunk: SectionChunk): ChunkVectorPayload {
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