/* eslint-disable @typescript-eslint/require-await */
import { describe, expect, it, vi } from "vitest";

import { buildPrincipal } from "../auth/acl.js";
import { KnowledgeNotFoundError } from "../knowledge/errors.js";
import type { KnowledgeService } from "../knowledge/knowledge-service.js";
import type {
  DocumentSectionResult,
  ListedSource,
  SearchKnowledgeResultItem,
} from "../knowledge/types.js";
import type { AnswerGenerator } from "./answer-generator.js";
import { ABSTAIN_ANSWER } from "./constants.js";
import { LangGraphAskWorkflow } from "./graph.js";

const handbookHit: SearchKnowledgeResultItem = {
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
  content: "hours",
  body: "Office hours are 9am to 5pm.",
  score: 0.9,
};

function mockKnowledgeService(
  impl: KnowledgeService["searchKnowledge"],
): KnowledgeService {
  return {
    searchKnowledge: impl,
    async getDocumentSection(): Promise<DocumentSectionResult> {
      throw new KnowledgeNotFoundError();
    },
    async listSources(): Promise<ListedSource[]> {
      return [];
    },
  };
}

describe("LangGraph ask workflow", () => {
  it("refuses when retrieval never returns relevant evidence", async () => {
    const search = vi.fn(async () => [] as SearchKnowledgeResultItem[]);
    const generate = vi.fn<AnswerGenerator["generate"]>();
    const workflow = new LangGraphAskWorkflow({
      knowledgeService: mockKnowledgeService(search),
      answerGenerator: { generate },
    });

    const result = await workflow.invoke({
      question: "What are office hours?",
      principal: buildPrincipal("general", "general"),
    });

    expect(result.outcome).toBe("refused");
    expect(result.answer).toBe(ABSTAIN_ANSWER);
    expect(result.citations).toEqual([]);
    expect(search).toHaveBeenCalledTimes(2);
    expect(generate).not.toHaveBeenCalled();
  });

  it("rewrites the query only once before refusing", async () => {
    const search = vi.fn(async (_principal, query: string) => {
      if (query.includes("handbook")) {
        return [handbookHit];
      }
      return [];
    });

    const workflow = new LangGraphAskWorkflow({
      knowledgeService: mockKnowledgeService(search),
      answerGenerator: {
        generate: async () => ({
          answer: "9am to 5pm per Employee Handbook (Office Hours).",
          citedSourceKeys: ["handbook:hours"],
        }),
      },
    });

    const result = await workflow.invoke({
      question: "When do offices open?",
      principal: buildPrincipal("general", "general"),
    });

    expect(search).toHaveBeenCalledTimes(2);
    expect(result.outcome).toBe("answered");
    expect(result.citations[0]?.docId).toBe("handbook");
  });

  it("refuses when the generator cites evidence ids not retrieved", async () => {
    const workflow = new LangGraphAskWorkflow({
      knowledgeService: mockKnowledgeService(async () => [handbookHit]),
      answerGenerator: {
        generate: async () => ({
          answer: "Some unsupported claim.",
          citedSourceKeys: ["finance:pay"],
        }),
      },
    });

    const result = await workflow.invoke({
      question: "Pay bands?",
      principal: buildPrincipal("finance", "finance"),
    });

    expect(result.outcome).toBe("refused");
    expect(result.answer).toBe(ABSTAIN_ANSWER);
  });

  it("never calls generate when cross-team retrieval is empty", async () => {
    const generate = vi.fn<AnswerGenerator["generate"]>();
    const workflow = new LangGraphAskWorkflow({
      knowledgeService: mockKnowledgeService(async (principal) => {
        if (principal.team === "hr") {
          return [handbookHit];
        }
        return [];
      }),
      answerGenerator: { generate },
    });

    const result = await workflow.invoke({
      question: "office hours",
      principal: buildPrincipal("finance", "finance"),
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result.answer).toBe(ABSTAIN_ANSWER);
  });

  it("returns validated citations for grounded answers", async () => {
    const workflow = new LangGraphAskWorkflow({
      knowledgeService: mockKnowledgeService(async () => [handbookHit]),
      answerGenerator: {
        generate: async () => ({
          answer: "Hours are 9am to 5pm.",
          citedSourceKeys: ["handbook:hours"],
        }),
      },
    });

    const result = await workflow.invoke({
      question: "Office hours?",
      principal: buildPrincipal("general", "general"),
    });

    expect(result.outcome).toBe("answered");
    expect(result.citations).toHaveLength(1);
    expect(result.answer).toContain("9am to 5pm");
    expect(result.citations[0]?.sectionHeading).toBe("Office Hours");
  });
});