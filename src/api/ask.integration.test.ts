/* eslint-disable @typescript-eslint/require-await */
import { afterEach, describe, expect, it } from "vitest";

import { ABSTAIN_ANSWER } from "../agent/constants.js";
import { LangGraphAskWorkflow } from "../agent/graph.js";
import { EvidenceSummaryAnswerGenerator } from "../agent/answer-generator.js";
import type { AskWorkflow, AskWorkflowInput, AskWorkflowResult } from "../agent/types.js";
import { createInMemoryAuditService } from "../audit/logger.js";
import { KnowledgeNotFoundError } from "../knowledge/errors.js";
import type { KnowledgeService } from "../knowledge/knowledge-service.js";
import type {
  DocumentSectionResult,
  KnowledgeCitation,
  ListedSource,
  SearchKnowledgeResultItem,
} from "../knowledge/types.js";
import { buildApp } from "./build-app.js";
import type { AskResponse } from "./types.js";
import { StaticReadinessProbe } from "./readiness.js";
import { buildTestEnv, testApiKeys } from "./test-env.js";

const hrCitation: KnowledgeCitation = {
  docId: "hr-handbook",
  title: "HR Handbook",
  version: "2.0",
  date: "2024-06-01",
  sectionId: "leave",
  sectionHeading: "Leave Policy",
  chapterHeading: "Benefits",
  sourcePath: "data/hr/handbook.md",
  sourceLineStart: 42,
  level: 2,
};

function mockAskWorkflow(
  handler: (input: AskWorkflowInput) => Promise<AskWorkflowResult>,
): AskWorkflow {
  return { invoke: handler };
}

function rbacKnowledgeService(): KnowledgeService {
  return {
    async searchKnowledge(principal, query): Promise<SearchKnowledgeResultItem[]> {
      if (!principal.allowedDocTeams.includes("hr")) {
        return [];
      }
      if (!query.toLowerCase().includes("leave")) {
        return [];
      }
      return [
        {
          citation: hrCitation,
          content: "Leave policy content",
          body: "Employees receive 20 days of annual leave.",
          score: 0.9,
        },
      ];
    },
    async getDocumentSection(): Promise<DocumentSectionResult> {
      throw new KnowledgeNotFoundError();
    },
    async listSources(): Promise<ListedSource[]> {
      return [];
    },
  };
}

describe("POST /ask integration", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("returns 401 for invalid API key", async () => {
    const audit = createInMemoryAuditService();
    app = await buildApp({
      env: buildTestEnv(),
      auditLogger: audit,
      askWorkflow: mockAskWorkflow(async () => ({
        answer: "unused",
        citations: [],
        outcome: "answered",
      })),
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    const response = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": "not-a-real-key" },
      payload: { question: "What is leave policy?" },
    });

    expect(response.statusCode).toBe(401);
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0]?.outcome).toBe("unauthorized");
  });

  it("returns answer and citations from the workflow", async () => {
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: mockAskWorkflow(async () => ({
        answer: "Office hours are 9am to 5pm.",
        citations: [hrCitation],
        outcome: "answered",
      })),
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    const response = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.GENERAL_API_KEY },
      payload: { question: "When are office hours?" },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<AskResponse>();
    expect(body.answer).toContain("9am");
    expect(body.citations).toHaveLength(1);
    expect(body.citations[0]?.docId).toBe("hr-handbook");
  });

  it("returns abstention when workflow refuses", async () => {
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: mockAskWorkflow(async () => ({
        answer: ABSTAIN_ANSWER,
        citations: [],
        outcome: "refused",
      })),
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    const response = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.FINANCE_API_KEY },
      payload: { question: "Unknown topic" },
    });

    const body = response.json<AskResponse>();
    expect(response.statusCode).toBe(200);
    expect(body.answer).toBe(ABSTAIN_ANSWER);
    expect(body.citations).toEqual([]);
  });

  it("enforces cross-team restrictions via server-side principal", async () => {
    const workflow = new LangGraphAskWorkflow({
      knowledgeService: rbacKnowledgeService(),
      answerGenerator: new EvidenceSummaryAnswerGenerator(),
    });

    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: workflow,
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    const financeResponse = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.FINANCE_API_KEY },
      payload: { question: "What is the leave policy?" },
    });

    expect(financeResponse.statusCode).toBe(200);
    expect(financeResponse.json<AskResponse>().answer).toBe(ABSTAIN_ANSWER);

    const hrResponse = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.HR_API_KEY },
      payload: { question: "What is the leave policy?" },
    });

    const hrBody = hrResponse.json<AskResponse>();
    expect(hrResponse.statusCode).toBe(200);
    expect(hrBody.answer).not.toBe(ABSTAIN_ANSWER);
    expect(hrBody.citations[0]?.docId).toBe("hr-handbook");
  });

  it("never treats client team field as authoritative", async () => {
    let seenTeam: string | undefined;
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: mockAskWorkflow(async (input) => {
        seenTeam = input.principal.team;
        return { answer: "ok", citations: [], outcome: "answered" };
      }),
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    const badBody = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.GENERAL_API_KEY },
      payload: { question: "test", team: "hr" },
    });
    expect(badBody.statusCode).toBe(400);

    await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.HR_API_KEY },
      payload: { question: "test" },
    });
    expect(seenTeam).toBe("hr");
  });

  it("writes audit records for ask calls without leaking secrets", async () => {
    const audit = createInMemoryAuditService();
    app = await buildApp({
      env: buildTestEnv(),
      auditLogger: audit,
      askWorkflow: mockAskWorkflow(async () => ({
        answer: "done",
        citations: [],
        outcome: "answered",
      })),
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.HR_API_KEY },
      payload: { question: "Pay cycle dates?" },
    });

    expect(audit.records).toHaveLength(1);
    const entry = audit.records[0];
    expect(entry?.endpoint).toBe("ask");
    expect(entry?.team).toBe("hr");
    expect(entry?.correlationId.length).toBeGreaterThan(0);
    expect(entry?.query).toBe("Pay cycle dates?");
    expect(entry?.outcome).toBe("answered");
    expect(JSON.stringify(entry)).not.toContain(testApiKeys.HR_API_KEY);
  });
});

describe("GET /ready", () => {
  it("returns ready when probe succeeds", async () => {
    const audit = createInMemoryAuditService();
    const app = await buildApp({
      env: buildTestEnv(),
      auditLogger: audit,
      readinessProbe: new StaticReadinessProbe({
        ready: true,
        checks: { metadata_store: true, vector_store: true },
      }),
      askWorkflow: mockAskWorkflow(async () => ({
        answer: "x",
        citations: [],
        outcome: "answered",
      })),
    });

    const response = await app.inject({ method: "GET", url: "/ready" });
    expect(response.statusCode).toBe(200);
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0]?.endpoint).toBe("ready");
    await app.close();
  });
});