#!/usr/bin/env node
import "dotenv/config";

import { loadEvalFixtures } from "./lib/load-fixtures.js";
import { runEvaluation } from "./lib/eval-runner.js";

const fixtures = await loadEvalFixtures();
const report = await runEvaluation({
  mode: "agent",
  fixtures,
});

console.log(
  `Agent evaluation: ${report.summary.passedCases}/${report.summary.totalCases} passed (${(report.summary.passRate * 100).toFixed(1)}%)`,
);
if (report.summary.passedCases !== report.summary.totalCases) {
  for (const r of report.answerQuestions.filter((x) => !x.passed)) {
    console.log("Q fail", r.id, r.detail ?? r.actualAnswer?.slice(0, 120));
  }
  process.exitCode = 1;
}