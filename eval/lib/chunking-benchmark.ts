import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ChunkMode } from "../../src/config/env.js";
import { LangGraphAskWorkflow } from "../../src/agent/graph.js";
import { EvidenceSummaryAnswerGenerator } from "../../src/agent/answer-generator.js";
import { createAskWorkflow } from "../../src/agent/create-ask-workflow.js";
import type { AnswerQuestionFixture, QuestionEvalResult } from "./types.js";
import { buildEvalCorpusStack } from "./corpus-stack.js";
import {
  filterChunkingQuestions,
  isPrecisionSensitiveQuestion,
} from "./chunking-questions.js";
import { evaluateAnswerQuestion } from "./evaluate-answer-question.js";
import { defaultEvalRetrievalSettings } from "./retrieval-settings.js";
import { loadEvalFixtures } from "./load-fixtures.js";
import { DEFAULT_REPORT_DIR } from "./report.js";

const evalRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export interface ChunkingRowResult {
  chunkMode: ChunkMode;
  questionId: string;
  precisionSensitive: boolean;
  hitAt5: boolean;
  correctSubsectionCited: boolean;
  answerCorrect: boolean;
  citationCorrect: boolean;
  fullPass: boolean;
}

export interface ChunkingModeSummary {
  chunkMode: ChunkMode;
  questionCount: number;
  hitAt5Rate: number;
  subsectionCitationRate: number;
  answerAccuracyRate: number;
  fullPassRate: number;
  precisionSensitive: {
    hitAt5Rate: number;
    subsectionCitationRate: number;
    answerAccuracyRate: number;
  };
}

export interface ChunkingBenchmarkReport {
  generatedAt: string;
  embeddingModel: string;
  retrievalTopK: number;
  rerankTopK: number;
  rrfK: number;
  rerankEnabled: boolean;
  hitAtK: number;
  corpusDir: string;
  modes: ChunkingModeSummary[];
  rows: ChunkingRowResult[];
}

function toRow(chunkMode: ChunkMode, result: QuestionEvalResult): ChunkingRowResult {
  return {
    chunkMode,
    questionId: result.id,
    precisionSensitive: isPrecisionSensitiveQuestion(result.id),
    hitAt5: result.retrieval.hitAt5,
    correctSubsectionCited: result.retrieval.correctSectionCited,
    answerCorrect: result.answerScore.correct,
    citationCorrect: result.citationScore.correct,
    fullPass: result.passed,
  };
}

function summarizeMode(
  chunkMode: ChunkMode,
  rows: readonly ChunkingRowResult[],
): ChunkingModeSummary {
  const modeRows = rows.filter((row) => row.chunkMode === chunkMode);
  const count = modeRows.length;
  const rate = (values: boolean[]): number =>
    count === 0 ? 0 : values.filter(Boolean).length / count;

  const precisionRows = modeRows.filter((row) => row.precisionSensitive);

  return {
    chunkMode,
    questionCount: count,
    hitAt5Rate: rate(modeRows.map((row) => row.hitAt5)),
    subsectionCitationRate: rate(modeRows.map((row) => row.correctSubsectionCited)),
    answerAccuracyRate: rate(modeRows.map((row) => row.answerCorrect)),
    fullPassRate: rate(modeRows.map((row) => row.fullPass)),
    precisionSensitive: {
      hitAt5Rate: rate(precisionRows.map((row) => row.hitAt5)),
      subsectionCitationRate: rate(
        precisionRows.map((row) => row.correctSubsectionCited),
      ),
      answerAccuracyRate: rate(precisionRows.map((row) => row.answerCorrect)),
    },
  };
}

async function runMode(
  chunkMode: ChunkMode,
  questions: readonly AnswerQuestionFixture[],
  retrievalSettings: ReturnType<typeof defaultEvalRetrievalSettings>,
  corpusDir: string,
): Promise<{ rows: ChunkingRowResult[] }> {
  const stack = await buildEvalCorpusStack({
    corpusDir,
    chunkMode,
    retrieval: retrievalSettings,
  });

  try {
    const askWorkflow = createAskWorkflow({
      knowledgeService: stack.knowledgeService,
      answerGenerator: new EvidenceSummaryAnswerGenerator(),
    }) as LangGraphAskWorkflow;

    const rows: ChunkingRowResult[] = [];
    for (const fixture of questions) {
      const result = await evaluateAnswerQuestion(fixture, stack, askWorkflow, {
        chunkMode,
        hitLimit: 5,
      });
      rows.push(toRow(chunkMode, result));
    }
    return { rows };
  } finally {
    stack.close();
  }
}

export interface RunChunkingBenchmarkOptions {
  corpusDir?: string;
  outputDir?: string;
  questions?: readonly AnswerQuestionFixture[];
}

export async function runChunkingBenchmark(
  options: RunChunkingBenchmarkOptions = {},
): Promise<{ report: ChunkingBenchmarkReport; csvPath: string; markdownPath: string }> {
  const fixtures = options.questions
    ? filterChunkingQuestions([...options.questions])
    : filterChunkingQuestions((await loadEvalFixtures()).answerQuestions);

  if (fixtures.length === 0) {
    throw new Error("No Q15–35 fixtures found for chunking benchmark");
  }

  const retrievalSettings = defaultEvalRetrievalSettings();
  const corpusDir =
    options.corpusDir ?? path.join(evalRoot, "..", "data", "sample_docs");

  const chapter = await runMode("chapter", fixtures, retrievalSettings, corpusDir);
  const subsection = await runMode(
    "subsection",
    fixtures,
    retrievalSettings,
    corpusDir,
  );

  const rows = [...chapter.rows, ...subsection.rows];
  const report: ChunkingBenchmarkReport = {
    generatedAt: new Date().toISOString(),
    embeddingModel: retrievalSettings.embeddingModel,
    retrievalTopK: retrievalSettings.retrievalTopK,
    rerankTopK: retrievalSettings.rerankTopK,
    rrfK: retrievalSettings.rrfK,
    rerankEnabled: retrievalSettings.enableRerank,
    hitAtK: 5,
    corpusDir,
    modes: [
      summarizeMode("chapter", rows),
      summarizeMode("subsection", rows),
    ],
    rows,
  };

  const outputDir = options.outputDir ?? DEFAULT_REPORT_DIR;
  await mkdir(outputDir, { recursive: true });
  const stamp = report.generatedAt.replace(/[:.]/g, "-");
  const csvPath = path.join(outputDir, `chunking-benchmark-${stamp}.csv`);
  const markdownPath = path.join(outputDir, `chunking-benchmark-${stamp}.md`);

  await writeFile(csvPath, renderChunkingCsv(report), "utf8");
  await writeFile(markdownPath, renderChunkingMarkdown(report), "utf8");

  return { report, csvPath, markdownPath };
}

export function renderChunkingCsv(report: ChunkingBenchmarkReport): string {
  const header = [
    "chunk_mode",
    "question_id",
    "precision_sensitive",
    "hit_at_5",
    "correct_subsection_cited",
    "answer_correct",
    "citation_correct",
    "full_pass",
  ].join(",");

  const lines = report.rows.map((row) =>
    [
      row.chunkMode,
      row.questionId,
      row.precisionSensitive ? "true" : "false",
      row.hitAt5 ? "true" : "false",
      row.correctSubsectionCited ? "true" : "false",
      row.answerCorrect ? "true" : "false",
      row.citationCorrect ? "true" : "false",
      row.fullPass ? "true" : "false",
    ].join(","),
  );

  return `${header}\n${lines.join("\n")}\n`;
}

export function renderChunkingMarkdown(report: ChunkingBenchmarkReport): string {
  const lines: string[] = [
    "# Chunking experiment — Employee Handbook (Q15–35)",
    "",
    `- Generated: ${report.generatedAt}`,
    `- Corpus: \`${report.corpusDir}\``,
    `- Embedding model (configured): **${report.embeddingModel}**`,
    `- Retrieval: topK=${report.retrievalTopK}, rerankTopK=${report.rerankTopK}, rrfK=${report.rrfK}, rerank=${report.rerankEnabled}`,
    `- Metrics at **hit@${report.hitAtK}**; subsection citation requires numbered subsection match`,
    `- Precision-sensitive cases: **Q31**, **Q35** (similar numbers in nearby sections)`,
    "",
    "## Mode comparison",
    "",
    "| Mode | Questions | hit@5 | Subsection cited | Answer correct | Full pass |",
    "|------|----------:|------:|-----------------:|---------------:|----------:|",
  ];

  for (const mode of report.modes) {
    lines.push(
      `| ${mode.chunkMode} | ${mode.questionCount} | ${pct(mode.hitAt5Rate)} | ${pct(mode.subsectionCitationRate)} | ${pct(mode.answerAccuracyRate)} | ${pct(mode.fullPassRate)} |`,
    );
  }

  lines.push(
    "",
    "### Precision-sensitive (Q31, Q35)",
    "",
    "| Mode | hit@5 | Subsection cited | Answer correct |",
    "|------|------:|-----------------:|---------------:|",
  );

  for (const mode of report.modes) {
    lines.push(
      `| ${mode.chunkMode} | ${pct(mode.precisionSensitive.hitAt5Rate)} | ${pct(mode.precisionSensitive.subsectionCitationRate)} | ${pct(mode.precisionSensitive.answerAccuracyRate)} |`,
    );
  }

  lines.push("", "## Per-question results", "");
  lines.push(
    "| Q | Precision | Chapter hit@5 | Chapter § cite | Chapter answer | Sub hit@5 | Sub § cite | Sub answer |",
    "|---|:---------:|:-------------:|:--------------:|:--------------:|:---------:|:----------:|:----------:|",
  );

  const questionIds = [...new Set(report.rows.map((row) => row.questionId))].sort(
    (left, right) =>
      Number.parseInt(left.slice(1), 10) - Number.parseInt(right.slice(1), 10),
  );

  for (const questionId of questionIds) {
    const chapter = report.rows.find(
      (row) => row.questionId === questionId && row.chunkMode === "chapter",
    );
    const subsection = report.rows.find(
      (row) => row.questionId === questionId && row.chunkMode === "subsection",
    );
    const precision = isPrecisionSensitiveQuestion(questionId) ? "yes" : "";
    lines.push(
      `| ${questionId} | ${precision} | ${flag(chapter?.hitAt5)} | ${flag(chapter?.correctSubsectionCited)} | ${flag(chapter?.answerCorrect)} | ${flag(subsection?.hitAt5)} | ${flag(subsection?.correctSubsectionCited)} | ${flag(subsection?.answerCorrect)} |`,
    );
  }

  lines.push(
    "",
    "_Answer expectations are loaded from `eval/fixtures/` only; they are not indexed or passed to retrieval._",
    "",
  );

  return lines.join("\n");
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function flag(value: boolean | undefined): string {
  if (value === undefined) {
    return "—";
  }
  return value ? "✓" : "✗";
}