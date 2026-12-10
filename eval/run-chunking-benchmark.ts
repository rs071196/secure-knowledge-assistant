#!/usr/bin/env node
import { runChunkingBenchmark } from "./lib/chunking-benchmark.js";

const { report, csvPath, markdownPath } = await runChunkingBenchmark();

const chapter = report.modes.find((mode) => mode.chunkMode === "chapter");
const subsection = report.modes.find((mode) => mode.chunkMode === "subsection");

console.log("Chunking benchmark complete.");
console.log(`  chapter:    hit@5 ${formatRate(chapter?.hitAt5Rate)} | subsection cite ${formatRate(chapter?.subsectionCitationRate)} | answers ${formatRate(chapter?.answerAccuracyRate)}`);
console.log(`  subsection: hit@5 ${formatRate(subsection?.hitAt5Rate)} | subsection cite ${formatRate(subsection?.subsectionCitationRate)} | answers ${formatRate(subsection?.answerAccuracyRate)}`);
console.log(`  CSV:      ${csvPath}`);
console.log(`  Markdown: ${markdownPath}`);

function formatRate(rate: number | undefined): string {
  if (rate === undefined) {
    return "n/a";
  }
  return `${(rate * 100).toFixed(1)}%`;
}