import type { FastifyInstance } from "fastify";

import { createAskWorkflow } from "../../src/agent/create-ask-workflow.js";
import { EvidenceSummaryAnswerGenerator } from "../../src/agent/answer-generator.js";
import { createInMemoryAuditService } from "../../src/audit/logger.js";
import { buildApp } from "../../src/api/build-app.js";
import { StaticReadinessProbe } from "../../src/api/readiness.js";
import { buildTestEnv } from "../../src/api/test-env.js";
import { ApiKeyStore } from "../../src/auth/key-store.js";
import type { Env } from "../../src/config/env.js";
import { buildEvalCorpusStack, type EvalCorpusStack } from "../../eval/lib/corpus-stack.js";
import { startMcpHttpServer, type McpHttpServer } from "../../src/mcp/http-server.js";

export const SECURITY_SECTION_MIN_MS = 25;
export const TIMING_SAMPLE_COUNT = 12;

export interface SecurityRegressionHarness {
  env: Env;
  stack: EvalCorpusStack;
  audit: ReturnType<typeof createInMemoryAuditService>;
  rest: FastifyInstance;
  mcp: McpHttpServer;
  close(): Promise<void>;
}

export async function createSecurityRegressionHarness(): Promise<SecurityRegressionHarness> {
  const audit = createInMemoryAuditService();
  const stack = await buildEvalCorpusStack({
    sectionLookupMinMs: SECURITY_SECTION_MIN_MS,
  });

  const env = buildTestEnv({
    LOG_LEVEL: "silent",
    LLM_API_KEY: "",
    MCP_PORT: 0,
  });
  const keyStore = ApiKeyStore.fromEnv(env);

  const askWorkflow = createAskWorkflow({
    knowledgeService: stack.knowledgeService,
    answerGenerator: new EvidenceSummaryAnswerGenerator(),
  });

  const rest = await buildApp({
    env,
    keyStore,
    askWorkflow,
    auditLogger: audit,
    readinessProbe: new StaticReadinessProbe({
      ready: true,
      checks: { metadata_store: true, vector_store: true },
    }),
  });

  const mcp = await startMcpHttpServer({
    env,
    keyStore,
    knowledgeService: stack.knowledgeService,
    auditLogger: audit,
  });

  return {
    env,
    stack,
    audit,
    rest,
    mcp,
    async close(): Promise<void> {
      await mcp.close();
      await rest.close();
      stack.close();
    },
  };
}