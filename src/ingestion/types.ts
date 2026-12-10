import type { DocTeam } from "../shared/types.js";
import type { ChunkMode } from "../config/env.js";

export interface DocumentMetadata {
  title: string;
  docId: string;
  team: DocTeam;
  /** ISO calendar date YYYY-MM-DD */
  date: string;
  version: string;
  /** Optional status line from front matter (e.g. current, superseded). */
  status?: string;
  /** Optional access label from front matter (e.g. HR only). */
  confidentiality?: string;
}

export interface ParsedMarkdownDocument {
  metadata: DocumentMetadata;
  body: string;
  sourcePath: string;
}

export interface MarkdownSection {
  sectionId: string;
  heading: string;
  chapterHeading: string | null;
  level: 2 | 3;
  body: string;
  lineStart: number;
}

export interface SectionChunk {
  chunkId: string;
  docId: string;
  title: string;
  team: DocTeam;
  date: string;
  version: string;
  status?: string;
  confidentiality?: string;
  isLatest: boolean;
  sectionId: string;
  sectionHeading: string;
  chapterHeading: string | null;
  level: 2 | 3;
  /** Text stored for retrieval (includes context prefix). */
  content: string;
  /** Section body without the context prefix. */
  body: string;
  sourcePath: string;
  /** 1-based line number where the section heading starts in the source file. */
  sourceLineStart: number;
}

export interface InvalidDocumentReport {
  sourcePath: string;
  issues: string[];
}

export interface SupersededDocumentReport {
  sourcePath: string;
  docId: string;
  version: string;
  supersededBy: { sourcePath: string; version: string };
}

export interface IngestionResult {
  chunks: SectionChunk[];
  latestDocuments: ParsedMarkdownDocument[];
  invalidDocuments: InvalidDocumentReport[];
  supersededDocuments: SupersededDocumentReport[];
  scannedFileCount: number;
}

export interface IngestCorpusOptions {
  corpusDir: string;
  chunkMode: ChunkMode;
}