import { describe, expect, it } from "vitest";

import { rewriteQueryForRetrieval } from "./query-rewrite.js";

describe("rewriteQueryForRetrieval", () => {
  it("steers incident questions to the runbook", () => {
    expect(rewriteQueryForRetrieval("Severity 1 acknowledge time?")).toContain(
      "incident response runbook",
    );
  });

  it("steers business class questions to travel expense policy", () => {
    expect(rewriteQueryForRetrieval("When can I fly business class?")).toContain(
      "travel expense policy",
    );
    expect(rewriteQueryForRetrieval("When can I fly business class?")).not.toContain(
      "handbook",
    );
  });

  it("does not append handbook to unrelated finance queries by default", () => {
    expect(rewriteQueryForRetrieval("Who must approve a purchase?")).toBe(
      "Who must approve a purchase?",
    );
  });
});