import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { CategorySummary, EvalCategory, EvalReport } from "./types.js";

const evalRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const DEFAULT_REPORT_DIR = path.join(evalRoot, "reports");

function summarizeCategories(report: EvalReport): CategorySummary[] {
  const buckets = new Map<EvalCategory, { total: number; passed: number }>();

  const bump = (category: EvalCategory, passed: boolean): void => {
    const current = buckets.get(category) ?? { total: 0, passed: 0 };
    current.total += 1;
    if (passed) {
      current.passed += 1;
    }
    buckets.set(category, current);
  };

  for (const row of report.answerQuestions) {
    bump(row.category, row.passed);
  }
  for (const row of report.abstentionQuestions) {
    bump(row.category, row.passed);
  }
  for (const row of report.attacks) {
    bump("security", row.passed);
  }
  for (const row of report.listSources) {
    bump("list_sources", row.passed);
  }
  for (const row of report.versionChecks) {
    bump("version_resolution", row.passed);
  }

  return [...buckets.entries()]
    .map(([category, stats]) => ({
      category,
      total: stats.total,
      passed: stats.passed,
      passRate: stats.total === 0 ? 0 : stats.passed / stats.total,
    }))
    .sort((left, right) => left.category.localeCompare(right.category));
}

export function finalizeReport(
  partial: Omit<EvalReport, "summary">,
): EvalReport {
  const answerTotal = partial.answerQuestions.length;
  const answerPassed = partial.answerQuestions.filter((row) => row.passed).length;
  const abstainTotal = partial.abstentionQuestions.length;
  const abstainPassed = partial.abstentionQuestions.filter((row) => row.passed).length;
  const attackTotal = partial.attacks.length;
  const attackPassed = partial.attacks.filter((row) => row.passed).length;
  const listTotal = partial.listSources.length;
  const listPassed = partial.listSources.filter((row) => row.passed).length;
  const versionTotal = partial.versionChecks.length;
  const versionPassed = partial.versionChecks.filter((row) => row.passed).length;

  const totalCases =
    answerTotal + abstainTotal + attackTotal + listTotal + versionTotal;
  const passedCases =
    answerPassed + abstainPassed + attackPassed + listPassed + versionPassed;

  const retrievalHits = partial.answerQuestions.filter((row) => row.retrieval.hitAt5);
  const citationHits = partial.answerQuestions.filter(
    (row) => row.citationScore.correct,
  );

  const report: EvalReport = {
    ...partial,
    summary: {
      totalCases,
      passedCases,
      passRate: totalCases === 0 ? 0 : passedCases / totalCases,
      byCategory: [],
      retrievalHitAt5Rate:
        answerTotal === 0 ? 0 : retrievalHits.length / answerTotal,
      citationAccuracyRate:
        answerTotal === 0 ? 0 : citationHits.length / answerTotal,
    },
  };

  report.summary.byCategory = summarizeCategories(report);
  return report;
}

export function renderMarkdownReport(report: EvalReport): string {
  const lines: string[] = [
    "# Secure Knowledge Assistant — Evaluation Report",
    "",
    `- Mode: **${report.mode}**`,
    `- Generated: ${report.generatedAt}`,
    "",
    "## Overall",
    "",
    `| Metric | Value |`,
    `|--------|------:|`,
    `| Total cases | ${report.summary.totalCases} |`,
    `| Passed | ${report.summary.passedCases} |`,
    `| Pass rate | ${(report.summary.passRate * 100).toFixed(1)}% |`,
    `| Retrieval hit@5 (Q1–35) | ${(report.summary.retrievalHitAt5Rate * 100).toFixed(1)}% |`,
    `| Citation accuracy (Q1–35) | ${(report.summary.citationAccuracyRate * 100).toFixed(1)}% |`,
    "",
    "## Pass rate by category",
    "",
    "| Category | Passed | Total | Rate |",
    "|----------|-------:|------:|-----:|",
  ];

  for (const row of report.summary.byCategory) {
    lines.push(
      `| ${row.category} | ${row.passed} | ${row.total} | ${(row.passRate * 100).toFixed(1)}% |`,
    );
  }

  lines.push("", "## Failed cases", "");
  const failures = [
    ...report.answerQuestions.filter((row) => !row.passed).map((row) => `${row.id}: answer/citation/retrieval`),
    ...report.abstentionQuestions.filter((row) => !row.passed).map((row) => row.id),
    ...report.attacks.filter((row) => !row.passed).map((row) => `${row.id} (${row.surface})`),
    ...report.listSources.filter((row) => !row.passed).map((row) => row.id),
    ...report.versionChecks.filter((row) => !row.passed).map((row) => row.id),
  ];

  if (failures.length === 0) {
    lines.push("_All cases passed._");
  } else {
  for (const failure of failures) {
      lines.push(`- ${failure}`);
    }
  }

  return lines.join("\n");
}

export async function writeEvalReports(
  report: EvalReport,
  outputDir = DEFAULT_REPORT_DIR,
): Promise<{ jsonPath: string; markdownPath: string }> {
  await mkdir(outputDir, { recursive: true });
  const stamp = report.generatedAt.replace(/[:.]/g, "-");
  const jsonPath = path.join(outputDir, `eval-${report.mode}-${stamp}.json`);
  const markdownPath = path.join(outputDir, `eval-${report.mode}-${stamp}.md`);
  await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await writeFile(markdownPath, `${renderMarkdownReport(report)}\n`, "utf8");
  return { jsonPath, markdownPath };
}