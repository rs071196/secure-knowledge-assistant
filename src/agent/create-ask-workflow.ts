import type { Env } from "../config/env.js";
import { createKnowledgeServiceFromEnv } from "../knowledge/create-knowledge-service.js";
import { createAnswerGeneratorFromEnv } from "./answer-generator.js";
import { LangGraphAskWorkflow, type AskGraphDeps } from "./graph.js";
import type { AskWorkflow } from "./types.js";

export function createAskWorkflow(deps: AskGraphDeps): AskWorkflow {
  return new LangGraphAskWorkflow(deps);
}

export function createAskWorkflowFromEnv(env: Env): AskWorkflow {
  return createAskWorkflow({
    knowledgeService: createKnowledgeServiceFromEnv(env),
    answerGenerator: createAnswerGeneratorFromEnv(env),
  });
}