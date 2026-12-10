import type { ChunkMode } from "../config/env.js";
import type { MarkdownSection } from "./types.js";

const HEADING_REGEX = /^(#{2,3})\s+(.+)$/;

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

function resolveSectionLevel(body: string, chunkMode: ChunkMode): 2 | 3 {
  if (chunkMode === "chapter") {
    return 2;
  }
  return /^###\s+/m.test(body) ? 3 : 2;
}

/**
 * Splits Markdown body into sections at `##` (chapter) or `###` (subsection) headings.
 */
export function splitIntoSections(
  body: string,
  docId: string,
  chunkMode: ChunkMode,
): MarkdownSection[] {
  const targetLevel = resolveSectionLevel(body, chunkMode);
  const lines = body.split("\n");

  let currentChapter: string | null = null;
  let currentChapterSlug: string | null = null;
  let currentHeading: string | null = null;
  let currentLevel: 2 | 3 | null = null;
  let currentLines: string[] = [];
  let lineStart = 1;
  const sections: MarkdownSection[] = [];

  const flush = (): void => {
    if (currentHeading === null || currentLevel === null) {
      return;
    }
    const sectionBody = currentLines.join("\n").trim();
    if (sectionBody.length === 0) {
      return;
    }

    const headingSlug = slugifyHeading(currentHeading);
    const sectionId =
      currentLevel === 3 && currentChapterSlug
        ? `${currentChapterSlug}/${headingSlug}`
        : headingSlug;

    sections.push({
      sectionId,
      heading: currentHeading,
      chapterHeading:
        currentLevel === 3 ? currentChapter : currentHeading,
      level: currentLevel,
      body: sectionBody,
      lineStart,
    });
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const match = HEADING_REGEX.exec(line);

    if (!match) {
      if (currentHeading !== null) {
        currentLines.push(line);
      }
      continue;
    }

    const marker = match[1] ?? "";
    const level = marker.length;
    const headingText = match[2]?.trim() ?? "";

    if (level === 2) {
      currentChapter = headingText;
      currentChapterSlug = slugifyHeading(headingText);
    }

    if (level !== targetLevel) {
      if (currentHeading !== null) {
        currentLines.push(line);
      }
      continue;
    }

    flush();
    currentHeading = headingText;
    currentLevel = level as 2 | 3;
    currentLines = [];
    lineStart = index + 1;
  }

  flush();

  if (sections.length === 0 && body.trim().length > 0) {
    sections.push({
      sectionId: docId,
      heading: docId,
      chapterHeading: null,
      level: 2,
      body: body.trim(),
      lineStart: 1,
    });
  }

  return sections;
}