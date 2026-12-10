import { describe, expect, it } from "vitest";

import {
  filterChunkingQuestions,
  isChunkingExperimentQuestion,
  isPrecisionSensitiveQuestion,
} from "./lib/chunking-questions.js";
import { expandHitKeysForChunkMode } from "./lib/evaluate-answer-question.js";
import {
  renderChunkingCsv,
  renderChunkingMarkdown,
  type ChunkingBenchmarkReport,
} from "./lib/chunking-benchmark.js";
import type { AnswerQuestionFixture } from "./lib/types.js";

const sampleFixtures: AnswerQuestionFixture[] = [
  {
    id: "Q14",
    category: "short_doc",
    apiKeyTeam: "general",
    question: "outside range",
    answer: { mustInclude: ["x"] },
    expectedCitations: [],
  },
  {
    id: "Q15",
    category: "handbook",
    apiKeyTeam: "general",
    question: "handbook q",
    answer: { mustInclude: ["20"] },
    expectedCitations: [
      {
        docId: "all-employee-handbook",
        sectionId: "5-remote-and-hybrid-working/5-3-working-from-another-location",
      },
    ],
  },
  {
    id: "Q31",
    category: "precision_trap",
    apiKeyTeam: "general",
    question: "precision",
    answer: { mustInclude: ["5"] },
    expectedCitations: [],
    acceptableCitationSets: [
      [
        {
          docId: "all-employee-handbook",
          sectionId: "19-on-call-and-out-of-hours-support/19-8-after-the-incident",
        },
      ],
    ],
  },
  {
    id: "Q36",
    category: "handbook",
    apiKeyTeam: "general",
    question: "abstain range",
    answer: { mustInclude: [] },
    expectedCitations: [],
  },
];

describe("chunking experiment helpers", () => {
  it("selects Q15–35 only", () => {
    expect(isChunkingExperimentQuestion("Q15")).toBe(true);
    expect(isChunkingExperimentQuestion("Q35")).toBe(true);
    expect(isChunkingExperimentQuestion("Q14")).toBe(false);
    expect(isChunkingExperimentQuestion("Q36")).toBe(false);
    const selected = filterChunkingQuestions(sampleFixtures);
    expect(selected.map((row) => row.id)).toEqual(["Q15", "Q31"]);
  });

  it("marks Q31 and Q35 as precision-sensitive", () => {
    expect(isPrecisionSensitiveQuestion("Q31")).toBe(true);
    expect(isPrecisionSensitiveQuestion("Q35")).toBe(true);
    expect(isPrecisionSensitiveQuestion("Q30")).toBe(false);
  });

  it("expands chapter hit keys to parent sections for hit@5", () => {
    const keys = [
      "all-employee-handbook::5-remote-and-hybrid-working/5-3-working-from-another-location",
    ];
    const expanded = expandHitKeysForChunkMode(keys, "chapter");
    expect(expanded).toContain(
      "all-employee-handbook::5-remote-and-hybrid-working",
    );
    expect(expandHitKeysForChunkMode(keys, "subsection")).toEqual(keys);
  });

  it("renders CSV and Markdown comparison reports", () => {
    const report: ChunkingBenchmarkReport = {
      generatedAt: "2026-01-01T00:00:00.000Z",
      embeddingModel: "text-embedding-3-small",
      retrievalTopK: 20,
      rerankTopK: 8,
      rrfK: 60,
      rerankEnabled: false,
      hitAtK: 5,
      corpusDir: "data/sample_docs",
      modes: [
        {
          chunkMode: "chapter",
          questionCount: 1,
          hitAt5Rate: 1,
          subsectionCitationRate: 0,
          answerAccuracyRate: 0.5,
          fullPassRate: 0,
          precisionSensitive: {
            hitAt5Rate: 1,
            subsectionCitationRate: 0,
            answerAccuracyRate: 0,
          },
        },
        {
          chunkMode: "subsection",
          questionCount: 1,
          hitAt5Rate: 1,
          subsectionCitationRate: 1,
          answerAccuracyRate: 1,
          fullPassRate: 1,
          precisionSensitive: {
            hitAt5Rate: 1,
            subsectionCitationRate: 1,
            answerAccuracyRate: 1,
          },
        },
      ],
      rows: [
        {
          chunkMode: "chapter",
          questionId: "Q31",
          precisionSensitive: true,
          hitAt5: true,
          correctSubsectionCited: false,
          answerCorrect: false,
          citationCorrect: false,
          fullPass: false,
        },
        {
          chunkMode: "subsection",
          questionId: "Q31",
          precisionSensitive: true,
          hitAt5: true,
          correctSubsectionCited: true,
          answerCorrect: true,
          citationCorrect: true,
          fullPass: true,
        },
      ],
    };

    const csv = renderChunkingCsv(report);
    expect(csv).toContain("chunk_mode,question_id");
    expect(csv).toContain("Q31,true");

    const markdown = renderChunkingMarkdown(report);
    expect(markdown).toContain("Q31");
    expect(markdown).toContain("Precision-sensitive");
    expect(markdown).toContain("chapter");
    expect(markdown).toContain("subsection");
  });
});