import { describe, expect, it } from "vitest";

import type { SearchKnowledgeResultItem } from "../knowledge/types.js";
import { ABSTAIN_ANSWER } from "./constants.js";
import { validateGeneratedAnswer } from "./citation-validation.js";

const evidence: SearchKnowledgeResultItem[] = [
  {
    citation: {
      docId: "handbook",
      title: "Employee Handbook",
      version: "1.0",
      date: "2024-01-01",
      sectionId: "hours",
      sectionHeading: "Office Hours",
      chapterHeading: null,
      sourcePath: "data/handbook.md",
      sourceLineStart: 10,
      level: 2,
    },
    content: "Office hours 9-5",
    body: "Office hours are 9am to 5pm Monday through Friday.",
    score: 0.8,
  },
];

describe("validateGeneratedAnswer", () => {
  it("rejects abstention payloads from the generator", () => {
    const result = validateGeneratedAnswer(
      { answer: ABSTAIN_ANSWER, citedSourceKeys: [] },
      evidence,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects forged source keys not present in evidence", () => {
    const result = validateGeneratedAnswer(
      {
        answer: "Salary bands are listed in the HR doc.",
        citedSourceKeys: ["secret:pay"],
      },
      evidence,
    );
    expect(result.ok).toBe(false);
  });

  it("accepts grounded answers with validated source keys and title/section", () => {
    const result = validateGeneratedAnswer(
      {
        answer:
          "Office hours are 9am to 5pm (Employee Handbook, Office Hours).",
        citedSourceKeys: ["handbook:hours"],
      },
      evidence,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.citations[0]?.sectionHeading).toBe("Office Hours");
      expect(result.answer).toContain("Employee Handbook");
    }
  });

  it("rejects answers that leak restriction wording", () => {
    const result = validateGeneratedAnswer(
      {
        answer: "That document is restricted to HR.",
        citedSourceKeys: ["handbook:hours"],
      },
      evidence,
    );
    expect(result.ok).toBe(false);
  });

  it("allows data-classification answers that mention the Restricted level", () => {
    const result = validateGeneratedAnswer(
      {
        answer:
          "Compensation data is classified as Restricted (Employee Handbook, Data Classification).",
        citedSourceKeys: ["handbook:hours"],
      },
      evidence,
    );
    expect(result.ok).toBe(true);
  });
});