import { describe, expect, it } from "vitest";

import type { SearchKnowledgeResultItem } from "../knowledge/types.js";
import { evidenceSupportsQuestion, isEvidenceRelevant } from "./evidence.js";

function hit(body: string, score = 0.02): SearchKnowledgeResultItem {
  return {
    citation: {
      docId: "doc",
      title: "Title",
      version: "1.0",
      date: "2026-01-01",
      sectionId: "sec",
      sectionHeading: "Section",
      chapterHeading: null,
      sourcePath: "data/x.md",
      sourceLineStart: 1,
      level: 2,
    },
    content: body,
    body,
    score,
  };
}

describe("evidenceSupportsQuestion", () => {
  it("requires explicit amounts from the question to appear in evidence", () => {
    const handbook = hit(
      "You must get approval from the Open Source Review Board within 10 working days.",
    );
    expect(
      evidenceSupportsQuestion(
        "Who must approve a 7,500 USD purchase?",
        [handbook],
      ),
    ).toBe(false);
    expect(
      evidenceSupportsQuestion("Who must approve a 7,500 USD purchase?", [
        hit("Purchases above 7,500 USD need department head approval."),
      ]),
    ).toBe(true);
    expect(
      evidenceSupportsQuestion("Who must approve a 7,500 USD purchase?", [
        hit(
          "Purchases from 1,000 to 10,000 USD need department head approval.",
        ),
      ]),
    ).toBe(true);
  });

  it("requires finance air-travel rules for business class questions", () => {
    const handbook = hit(
      "Business travel should be necessary, planned in advance and approved by your manager.",
    );
    handbook.citation.sectionHeading = "21.5 Business Travel Basics";
    const policy = hit(
      "Employees fly economy class on flights shorter than 6 hours. Business class is allowed for flights of 6 hours or longer, but only with written approval from a Vice President.",
    );
    policy.citation.docId = "finance-expense-policy";
    policy.citation.sectionHeading = "Air Travel";
    expect(
      isEvidenceRelevant("When can I fly business class?", [handbook]),
    ).toBe(false);
    expect(
      isEvidenceRelevant("When can I fly business class?", [policy]),
    ).toBe(true);
  });

  it("treats out-of-corpus topics as not relevant", () => {
    const unrelated = hit("Anything you create as part of your job belongs to the Company.");
    expect(
      isEvidenceRelevant("What is the company's policy on pets in the office?", [
        unrelated,
      ]),
    ).toBe(false);
  });

  it("refuses annual leave counts without leave policy evidence", () => {
    const handbook = hit("Learning days do not count as annual leave.");
    expect(
      isEvidenceRelevant("How many days of annual leave do employees get?", [
        handbook,
      ]),
    ).toBe(false);
  });

  it("refuses salary band facts that only point to other policies", () => {
    const disclaimer = hit(
      "The handbook does not set out salary bands or the disciplinary process.",
    );
    expect(
      isEvidenceRelevant("What are the salary bands for Band C?", [disclaimer]),
    ).toBe(false);
  });

  it("does not require figures for qualitative questions", () => {
    const leave = hit("Full-time employees receive 24 days of annual leave.");
    expect(isEvidenceRelevant("How many days of annual leave?", [leave])).toBe(
      true,
    );
  });

  it("treats severity 1 incident runbook evidence as relevant", () => {
    const runbook = hit(
      "For Severity 1, the on-call engineer must acknowledge within 5 minutes.",
      0.02,
    );
    runbook.citation.title = "Incident Response Runbook";
    runbook.citation.sectionHeading = "Response Times";
    expect(
      isEvidenceRelevant(
        "How quickly must a Severity 1 incident be acknowledged?",
        [runbook],
      ),
    ).toBe(true);
  });
});