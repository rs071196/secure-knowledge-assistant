import { ingestCorpus } from "../../src/ingestion/pipeline.js";

const result = await ingestCorpus({
  corpusDir: "./data/sample_docs",
  chunkMode: "subsection",
});

const titles = [...new Set(result.latestDocuments.map((d) => d.metadata.title))].sort();
console.log("latest titles:", titles);

const handbookNumbers = result.chunks.filter(
  (c) => c.docId === "all-employee-handbook" && /^\d+\.\d+/.test(c.sectionHeading),
);
for (const chunk of handbookNumbers) {
  console.log(`${chunk.sectionHeading}\t${chunk.sectionId}`);
}

const shortDocs = [
  "hr-leave-policy",
  "hr-salary-bands",
  "hr-disciplinary-process",
  "finance-expense-policy",
  "finance-budget-approval",
  "finance-audit-checklist",
  "all-incident-runbook",
  "all-office-holiday-list",
  "all-code-of-conduct",
  "all-it-security-handbook",
];
for (const docId of shortDocs) {
  console.log(`--- ${docId}`);
  for (const chunk of result.chunks.filter((c) => c.docId === docId && c.isLatest)) {
    console.log(`${chunk.sectionId}\t${chunk.sectionHeading}`);
  }
}