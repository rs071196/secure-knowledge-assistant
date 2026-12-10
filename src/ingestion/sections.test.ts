import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { chunkDocument } from "./chunk.js";
import { readCorpusFile } from "./load.js";
import { parseMarkdownDocument } from "./parse.js";
import { splitIntoSections } from "./sections.js";

const repoRoot = path.resolve(
  fileURLToPath(new URL("../..", import.meta.url)),
);
const sampleDocsDir = path.join(repoRoot, "data", "sample_docs");

async function loadSample(relativePath: string) {
  const filePath = path.join(sampleDocsDir, relativePath);
  const source = await readCorpusFile(filePath);
  const parsed = parseMarkdownDocument(source, filePath);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) {
    throw new Error(`failed to parse ${relativePath}`);
  }
  return parsed.document;
}

describe("Leave Policy version chunking", () => {
  it("v2 chapter mode yields four ## sections with hierarchy preserved", async () => {
    const document = await loadSample("hr_leave_policy_v2.md");
    const sections = splitIntoSections(
      document.body,
      document.metadata.docId,
      "chapter",
    );

    expect(sections).toHaveLength(4);
    expect(sections.map((section) => section.sectionId)).toEqual([
      "annual-leave",
      "sick-leave",
      "parental-leave",
      "requesting-leave",
    ]);
    expect(sections.every((section) => section.level === 2)).toBe(true);
    expect(sections[0]?.body).toContain("24 days");
  });

  it("v1 content differs and is not mixed into v2 chunks", async () => {
    const v1 = await loadSample("hr_leave_policy_v1.md");
    const v2 = await loadSample("hr_leave_policy_v2.md");

    const v1Sections = splitIntoSections(
      v1.body,
      v1.metadata.docId,
      "chapter",
    );
    const v2Chunks = chunkDocument(v2, "chapter", true);

    expect(v1Sections[0]?.body).toContain("20 days");
    expect(v2Chunks[0]?.body).toContain("24 days");
    expect(v2Chunks.every((chunk) => !chunk.body.includes("20 days"))).toBe(
      true,
    );
  });

  it("uses chapter prefix without parent chapter for ## chunks", async () => {
    const document = await loadSample("hr_leave_policy_v2.md");
    const chunks = chunkDocument(document, "chapter", true);
    const annual = chunks.find((chunk) => chunk.sectionId === "annual-leave");

    expect(annual?.content).toBe(
      "Document: Leave Policy | Chapter: Annual Leave\n\n" + annual?.body,
    );
    expect(annual?.chapterHeading).toBe("Annual Leave");
    expect(annual?.sectionHeading).toBe("Annual Leave");
  });
});

describe("chunk mode boundaries", () => {
  it("chapter mode never splits below ## even when ### exists", async () => {
    const document = await loadSample("employee_handbook.md");
    const chapterSections = splitIntoSections(
      document.body,
      document.metadata.docId,
      "chapter",
    );
    const subsectionSections = splitIntoSections(
      document.body,
      document.metadata.docId,
      "subsection",
    );

    const h2Count = (document.body.match(/^##\s+/gm) ?? []).length;
    const h3Count = (document.body.match(/^###\s+/gm) ?? []).length;

    expect(chapterSections).toHaveLength(h2Count);
    expect(subsectionSections).toHaveLength(h3Count);
    expect(chapterSections.every((section) => section.level === 2)).toBe(
      true,
    );
  });
});