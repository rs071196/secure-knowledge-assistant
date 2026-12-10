import { isDocTeamAllowed } from "../auth/acl.js";
import type { DocTeam } from "../shared/types.js";
import type { StoredChunkRecord } from "./metadata-store.js";

export interface ChunkCitation {
  chunkId: string;
  docId: string;
  title: string;
  version: string;
  date: string;
  sectionId: string;
  sectionHeading: string;
  chapterHeading: string | null;
  sourcePath: string;
  sourceLineStart: number;
  level: 2 | 3;
}

export function toChunkCitation(chunk: StoredChunkRecord): ChunkCitation {
  return {
    chunkId: chunk.chunkId,
    docId: chunk.docId,
    title: chunk.title,
    version: chunk.version,
    date: chunk.date,
    sectionId: chunk.sectionId,
    sectionHeading: chunk.sectionHeading,
    chapterHeading: chunk.chapterHeading,
    sourcePath: chunk.sourcePath,
    sourceLineStart: chunk.sourceLineStart,
    level: chunk.level,
  };
}

/**
 * Strips chunks that fail ACL or version checks before exposing content/citations.
 */
export function filterAuthorizedChunks(
  chunks: readonly StoredChunkRecord[],
  allowedDocTeams: readonly DocTeam[],
  latestOnly = true,
): StoredChunkRecord[] {
  return chunks.filter(
    (chunk) =>
      isDocTeamAllowed(allowedDocTeams, chunk.team) &&
      (!latestOnly || chunk.isLatest),
  );
}