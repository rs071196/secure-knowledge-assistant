#!/usr/bin/env node
import "dotenv/config";

import { loadEvalFixtures } from "./lib/load-fixtures.js";
import { runEvaluation } from "./lib/eval-runner.js";
import { createLiveEvalSurface } from "./lib/live-client.js";
import { resolveEvalApiKeysFromEnv } from "./lib/keys.js";
import { loadEnv } from "../src/config/env.js";

const env = loadEnv();
const restBaseUrl = process.env.EVAL_REST_URL ?? `http://127.0.0.1:${env.PORT}`;
const mcpBaseUrl = process.env.EVAL_MCP_URL ?? `http://127.0.0.1:${env.MCP_PORT}`;

const liveSurface = createLiveEvalSurface({ restBaseUrl, mcpBaseUrl });
const fixtures = await loadEvalFixtures();

const report = await runEvaluation({
  mode: "live",
  fixtures,
  liveSurface,
  keys: resolveEvalApiKeysFromEnv(),
});

console.log(
  `Live evaluation: ${report.summary.passedCases}/${report.summary.totalCases} passed (${(report.summary.passRate * 100).toFixed(1)}%)`,
);
if (report.summary.passedCases !== report.summary.totalCases) {
  process.exitCode = 1;
}