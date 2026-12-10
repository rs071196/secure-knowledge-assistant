import { describe, expect, it } from "vitest";

import type { SearchKnowledgeResultItem } from "../knowledge/types.js";
import {
  coerceCitationKeys,
  EvidenceSummaryAnswerGenerator,
} from "./answer-generator.js";
import { ABSTAIN_ANSWER } from "./constants.js";

const sampleEvidence: SearchKnowledgeResultItem[] = [
  {
    citation: {
      docId: "handbook",
      title: "Employee Handbook",
      version: "1.0",
      date: "2024-01-01",
      sectionId: "leave",
      sectionHeading: "Leave Policy",
      chapterHeading: null,
      sourcePath: "data/handbook.md",
      sourceLineStart: 3,
      level: 2,
    },
    content: "leave",
    body: "Employees receive 20 days paid leave.",
    score: 0.7,
  },
];

describe("EvidenceSummaryAnswerGenerator", () => {
  it("abstains without evidence", async () => {
    const generator = new EvidenceSummaryAnswerGenerator();
    const result = await generator.generate({
      question: "Leave?",
      evidence: [],
    });
    expect(result.answer).toBe(ABSTAIN_ANSWER);
    expect(result.citedSourceKeys).toEqual([]);
  });

  it("replaces placeholder citation keys with a grounded evidence key", () => {
    const coerced = coerceCitationKeys(
      { answer: "within 5 minutes", citedSourceKeys: ["doc_id:section_id"] },
      sampleEvidence,
      sampleEvidence[0],
    );
    expect(coerced.citedSourceKeys).toEqual(["handbook:leave"]);
    expect(coerced.answer).toBe("within 5 minutes");
  });

  it("returns cited source keys from the top hit", async () => {
    const generator = new EvidenceSummaryAnswerGenerator();
    const result = await generator.generate({
      question: "Leave?",
      evidence: sampleEvidence,
    });
    expect(result.citedSourceKeys).toEqual(["handbook:leave"]);
    expect(result.answer).toContain("Employee Handbook");
    expect(result.answer).toContain("Leave Policy");
  });
});