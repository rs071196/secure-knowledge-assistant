#!/usr/bin/env node
import { loadEvalFixtures } from "./lib/load-fixtures.js";
import { runEvaluation } from "./lib/eval-runner.js";

const fixtures = await loadEvalFixtures();
const report = await runEvaluation({
  mode: "mock",
  fixtures,
});

console.log(
  `Mock evaluation: ${report.summary.passedCases}/${report.summary.totalCases} passed (${(report.summary.passRate * 100).toFixed(1)}%)`,
);
if (report.summary.passedCases !== report.summary.totalCases) {
  process.exitCode = 1;
}