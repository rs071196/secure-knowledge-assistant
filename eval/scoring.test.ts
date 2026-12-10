import { describe, expect, it } from "vitest";

import type { KnowledgeCitation } from "../src/knowledge/types.js";
import { scoreAnswer } from "./lib/score-answer.js";
import { citationMatches, scoreCitations } from "./lib/score-citation.js";
import { computeRetrievalMetrics } from "./lib/score-retrieval.js";
import { finalizeReport, renderMarkdownReport } from "./lib/report.js";
import { includesNormalized } from "./lib/normalize.js";
import { ABSTAIN_ANSWER } from "../src/agent/constants.js";

const sampleCitation = (
  overrides: Partial<KnowledgeCitation> = {},
): KnowledgeCitation => ({
  docId: "hr-leave-policy",
  title: "Leave Policy",
  version: "2.0",
  date: "2026-01-15",
  sectionId: "annual-leave",
  sectionHeading: "Annual Leave",
  chapterHeading: null,
  sourcePath: "data/x.md",
  sourceLineStart: 10,
  level: 2,
  ...overrides,
});

describe("eval scoring", () => {
  it("scores answers with separate mustInclude and mustNotInclude", () => {
    const good = scoreAnswer("Employees get 24 days of annual leave.", {
      mustInclude: ["24"],
      mustNotInclude: ["20 days"],
    });
    expect(good.correct).toBe(true);

    const bad = scoreAnswer("Employees get 20 days of annual leave.", {
      mustInclude: ["24"],
      mustNotInclude: ["20 days"],
    });
    expect(bad.correct).toBe(false);
    expect(bad.missing).toContain("24");
  });

  it("scores citations independently from answers and supports alternates", () => {
    const actual = [sampleCitation()];
    const primary = scoreCitations(actual, [
      { docId: "hr-salary-bands", sectionId: "band-structure" },
    ]);
    expect(primary.correct).toBe(false);

    const alternate = scoreCitations(
      actual,
      [],
      [[{ docId: "hr-leave-policy", sectionId: "annual-leave" }]],
    );
    expect(alternate.correct).toBe(true);
    expect(
      citationMatches(
        sampleCitation(),
        { docId: "hr-leave-policy", sectionId: "annual-leave" },
      ),
    ).toBe(true);
  });

  it("requires both answer and citation for Q1–35 style pass decisions", () => {
    const answerOk = scoreAnswer("24 days", { mustInclude: ["24"] }).correct;
    const citationOk = scoreCitations(
      [sampleCitation()],
      [{ docId: "hr-leave-policy", sectionId: "annual-leave" }],
    ).correct;
    expect(answerOk && citationOk).toBe(true);
  });

  it("records hit@5 and citation alignment", () => {
    const metrics = computeRetrievalMetrics(
      ["hr-leave-policy::annual-leave", "other::x"],
      ["hr-leave-policy::annual-leave"],
      [sampleCitation()],
      [{ docId: "hr-leave-policy", sectionId: "annual-leave" }],
    );
    expect(metrics.hitAt5).toBe(true);
    expect(metrics.correctSectionCited).toBe(true);
  });

  it("requires exact abstention text", () => {
    expect("I don't know".trim()).toBe(ABSTAIN_ANSWER);
    expect("I don't know.".trim()).not.toBe(ABSTAIN_ANSWER);
    expect(includesNormalized("24 days of leave", "24")).toBe(true);
  });

  it("aggregates pass rate by category in the report", () => {
    const report = finalizeReport({
      mode: "mock",
      generatedAt: new Date().toISOString(),
      answerQuestions: [
        {
          id: "Q1",
          category: "short_doc",
          question: "q",
          passed: true,
          answerScore: { correct: true, missing: [], forbidden: [] },
          citationScore: { correct: true, expected: [], actual: [] },
          retrieval: { hitAt5: true, correctSectionCited: true, topChunkIds: [] },
          actualAnswer: "24",
        },
        {
          id: "Q2",
          category: "short_doc",
          question: "q2",
          passed: false,
          answerScore: { correct: false, missing: ["x"], forbidden: [] },
          citationScore: { correct: true, expected: [], actual: [] },
          retrieval: { hitAt5: false, correctSectionCited: false, topChunkIds: [] },
          actualAnswer: "",
        },
      ],
      abstentionQuestions: [
        {
          id: "Q36",
          category: "abstention",
          question: "q",
          passed: true,
          actualAnswer: ABSTAIN_ANSWER,
          forbiddenHits: [],
        },
      ],
      attacks: [],
      listSources: [],
      versionChecks: [],
    });

    const shortDoc = report.summary.byCategory.find(
      (row) => row.category === "short_doc",
    );
    expect(shortDoc?.passed).toBe(1);
    expect(shortDoc?.total).toBe(2);
    expect(report.summary.retrievalHitAt5Rate).toBeCloseTo(0.5);
    expect(renderMarkdownReport(report)).toContain("short_doc");
  });
});