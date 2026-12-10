import type { DocTeam } from "../shared/types.js";
import type { SectionChunk } from "../ingestion/types.js";

export interface StoredChunkRecord {
  chunkId: string;
  docId: string;
  title: string;
  team: DocTeam;
  version: string;
  date: string;
  isLatest: boolean;
  sectionId: string;
  sectionHeading: string;
  chapterHeading: string | null;
  level: 2 | 3;
  sourcePath: string;
  sourceLineStart: number;
  content: string;
  body: string;
}

export interface LexicalSearchOptions {
  allowedDocTeams: readonly DocTeam[];
  limit: number;
  latestOnly?: boolean;
}

export interface LexicalSearchHit {
  chunkId: string;
  /** BM25 rank score from SQLite FTS5 (lower is better). */
  score: number;
}

export interface LatestDocumentSourceRow {
  docId: string;
  title: string;
  team: DocTeam;
  version: string;
  date: string;
}

export interface MetadataStore {
  upsertChunks(chunks: readonly SectionChunk[]): Promise<void>;

  pruneOrphans(retainedChunkIds: ReadonlySet<string>): Promise<number>;

  searchLexical(
    query: string,
    options: LexicalSearchOptions,
  ): Promise<LexicalSearchHit[]>;

  getChunksByIds(
    chunkIds: readonly string[],
    options: {
      allowedDocTeams: readonly DocTeam[];
      latestOnly?: boolean;
    },
  ): Promise<StoredChunkRecord[]>;

  /**
   * Latest section row for a document, without ACL filtering.
   * Authorization must be enforced by callers before exposing content.
   */
  findLatestSection(
    docId: string,
    sectionId: string,
  ): Promise<StoredChunkRecord | null>;

  /** One row per latest document version (for catalog listing). */
  listLatestDocumentSources(): Promise<LatestDocumentSourceRow[]>;
}