import { describe, expect, it } from "vitest";

import { isExcludedCorpusPath } from "../src/ingestion/exclusions.js";
import { FIXTURES_DIR } from "./lib/load-fixtures.js";
import { ingestCorpus } from "../src/ingestion/pipeline.js";
import path from "node:path";

describe("eval fixture isolation", () => {
  it("marks eval fixtures and test questions as non-corpus paths", () => {
    expect(isExcludedCorpusPath("eval/fixtures/answer-questions.json")).toBe(true);
    expect(isExcludedCorpusPath("docs/test_questions/test_questions_all.md.pdf")).toBe(
      true,
    );
    expect(isExcludedCorpusPath(path.join(FIXTURES_DIR, "attacks.json"))).toBe(true);
  });

  it("does not scan eval fixtures during ingestion", async () => {
    const result = await ingestCorpus({
      corpusDir: "data/sample_docs",
      chunkMode: "subsection",
    });
    const paths = result.chunks.map((chunk) => chunk.sourcePath);
    expect(paths.some((sourcePath) => sourcePath.includes("eval/fixtures"))).toBe(
      false,
    );
    expect(paths.some((sourcePath) => sourcePath.includes("test_questions"))).toBe(
      false,
    );
  });
});