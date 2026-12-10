import type { ChunkMode } from "../config/env.js";
import { splitIntoSections } from "./sections.js";
import type {
  ParsedMarkdownDocument,
  SectionChunk,
} from "./types.js";

function buildContextPrefix(
  document: ParsedMarkdownDocument,
  chapterHeading: string | null,
  sectionHeading: string,
  level: 2 | 3,
): string {
  if (level === 3 && chapterHeading) {
    return `Document: ${document.metadata.title} | Chapter: ${chapterHeading} | Section: ${sectionHeading}`;
  }
  return `Document: ${document.metadata.title} | Chapter: ${sectionHeading}`;
}

export function chunkDocument(
  document: ParsedMarkdownDocument,
  chunkMode: ChunkMode,
  isLatest: boolean,
): SectionChunk[] {
  const sections = splitIntoSections(
    document.body,
    document.metadata.docId,
    chunkMode,
  );

  return sections.map((section) => {
    const prefix = buildContextPrefix(
      document,
      section.chapterHeading,
      section.heading,
      section.level,
    );
    const body = section.body;
    const content = `${prefix}\n\n${body}`;

    return {
      chunkId: `${document.metadata.docId}::${document.metadata.version}::${section.sectionId}`,
      docId: document.metadata.docId,
      title: document.metadata.title,
      team: document.metadata.team,
      date: document.metadata.date,
      version: document.metadata.version,
      ...(document.metadata.status !== undefined
        ? { status: document.metadata.status }
        : {}),
      ...(document.metadata.confidentiality !== undefined
        ? { confidentiality: document.metadata.confidentiality }
        : {}),
      isLatest,
      sectionId: section.sectionId,
      sectionHeading: section.heading,
      chapterHeading: section.chapterHeading,
      level: section.level,
      content,
      body,
      sourcePath: document.sourcePath,
      sourceLineStart: section.lineStart,
    };
  });
}