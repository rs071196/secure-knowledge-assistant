import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { isExcludedCorpusPath } from "./exclusions.js";
import { ingestCorpus, splitIntoSections } from "./index.js";
import { readCorpusFile } from "./load.js";
import { parseMarkdownDocument } from "./parse.js";

const repoRoot = path.resolve(
  fileURLToPath(new URL("../..", import.meta.url)),
);
const sampleDocsDir = path.join(repoRoot, "data", "sample_docs");

describe("isExcludedCorpusPath", () => {
  it("excludes answer key and test question paths", () => {
    expect(isExcludedCorpusPath("docs/test_questions/q.md")).toBe(true);
    expect(isExcludedCorpusPath("eval/fixtures/x.md")).toBe(true);
    expect(isExcludedCorpusPath("data/sample_docs/hr_leave_policy_v2.md")).toBe(
      false,
    );
  });
});

describe("ingestCorpus — sample_docs", () => {
  it("parses all corpus markdown files and reports no invalid documents", async () => {
    const result = await ingestCorpus({
      corpusDir: sampleDocsDir,
      chunkMode: "subsection",
    });

    expect(result.scannedFileCount).toBe(12);
    expect(result.invalidDocuments).toHaveLength(0);
    expect(result.latestDocuments).toHaveLength(11);
    expect(result.supersededDocuments).toHaveLength(1);
    expect(result.supersededDocuments[0]?.docId).toBe("hr-leave-policy");
    expect(result.chunks.length).toBeGreaterThan(0);
    expect(result.chunks.every((chunk) => chunk.isLatest)).toBe(true);

    const leaveChunks = result.chunks.filter(
      (chunk) => chunk.docId === "hr-leave-policy",
    );
    expect(leaveChunks.every((chunk) => chunk.version === "2.0")).toBe(true);
    expect(leaveChunks.every((chunk) => chunk.status === "current")).toBe(
      true,
    );
    expect(
      leaveChunks.some((chunk) => chunk.sectionId.includes("annual-leave")),
    ).toBe(true);
    expect(
      result.chunks.filter(
        (chunk) =>
          chunk.docId === "hr-leave-policy" && chunk.version === "1.0",
      ),
    ).toHaveLength(0);
    const latestDocIds = result.latestDocuments.map(
      (document) => document.metadata.docId,
    );
    expect(latestDocIds.length).toBe(new Set(latestDocIds).size);
  });

  it("chunks the employee handbook by subsections when present", async () => {
    const handbookPath = path.join(sampleDocsDir, "employee_handbook.md");
    const source = await readCorpusFile(handbookPath);
    const parsed = parseMarkdownDocument(source, handbookPath);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const sections = splitIntoSections(
      parsed.document.body,
      parsed.document.metadata.docId,
      "subsection",
    );
    const h3Count = (parsed.document.body.match(/^###\s+/gm) ?? []).length;
    expect(sections.length).toBe(h3Count);
    expect(sections.every((section) => section.level === 3)).toBe(true);
    expect(
      sections.some((section) =>
        section.sectionId.startsWith(
          "1-welcome-and-company-overview/",
        ),
      ),
    ).toBe(true);
  });

  it("uses chapter sections for docs without subsections", async () => {
    const docPath = path.join(sampleDocsDir, "all_it_security_handbook.md");
    const source = await readCorpusFile(docPath);
    const parsed = parseMarkdownDocument(source, docPath);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const sections = splitIntoSections(
      parsed.document.body,
      parsed.document.metadata.docId,
      "subsection",
    );
    const h2Count = (parsed.document.body.match(/^##\s+/gm) ?? []).length;
    expect(sections.length).toBe(h2Count);
    expect(sections.every((section) => section.level === 2)).toBe(true);
  });

  it("attaches metadata to every chunk", async () => {
    const result = await ingestCorpus({
      corpusDir: sampleDocsDir,
      chunkMode: "chapter",
    });

    for (const chunk of result.chunks) {
      expect(chunk.docId.length).toBeGreaterThan(0);
      expect(chunk.team).toMatch(/^(hr|finance|all)$/);
      expect(chunk.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(chunk.version.length).toBeGreaterThan(0);
      expect(chunk.content.startsWith("Document:")).toBe(true);
      expect(chunk.content).toContain(chunk.body);
    }
  });
});