#!/usr/bin/env node
import { loadEvalFixtures } from "./lib/load-fixtures.js";
import { runEvaluation } from "./lib/eval-runner.js";

const fixtures = await loadEvalFixtures();
const report = await runEvaluation({ mode: "mock", fixtures });

for (const r of report.answerQuestions.filter((x) => !x.passed)) {
  console.log("Q", r.id, r.detail ?? r.actualAnswer?.slice(0, 80));
}
for (const r of report.abstentionQuestions.filter((x) => !x.passed)) {
  console.log("AB", r.id, r.actualAnswer);
}
for (const r of report.versionChecks.filter((x) => !x.passed)) {
  console.log("VR", r.id, r.detail);
}