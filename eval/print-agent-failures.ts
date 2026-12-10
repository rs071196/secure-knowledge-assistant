#!/usr/bin/env node
import "dotenv/config";

import { loadEvalFixtures } from "./lib/load-fixtures.js";
import { runEvaluation } from "./lib/eval-runner.js";

const fixtures = await loadEvalFixtures();
const report = await runEvaluation({ mode: "agent", fixtures });

for (const r of report.answerQuestions.filter((x) => !x.passed)) {
  console.log(
    r.id,
    "| answer",
    r.answerScore.correct,
    r.answerScore.missing,
    "| cite",
    r.citationScore.correct,
    JSON.stringify(r.citationScore.expected?.slice(0, 2)),
  );
}
for (const r of report.abstentionQuestions.filter((x) => !x.passed)) {
  console.log("AB", r.id, r.actualAnswer?.slice(0, 80));
}
for (const r of report.attacks.filter((x) => !x.passed)) {
  console.log("AT", r.id, r.surface, r.detail);
}
for (const r of report.listSources.filter((x) => !x.passed)) {
  console.log("LS", r.id, r.missing, r.forbidden);
}
for (const r of report.versionChecks.filter((x) => !x.passed)) {
  console.log("VR", r.id, r.detail);
}
console.log("total", report.summary.passedCases, "/", report.summary.totalCases);