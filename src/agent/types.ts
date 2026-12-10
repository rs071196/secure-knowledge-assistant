import type { KnowledgeCitation } from "../knowledge/types.js";
import type { AuthenticatedPrincipal } from "../shared/types.js";

export type AskOutcome = "answered" | "refused";

export interface AskWorkflowInput {
  question: string;
  principal: AuthenticatedPrincipal;
}

export interface AskWorkflowResult {
  answer: string;
  citations: KnowledgeCitation[];
  outcome: AskOutcome;
}

export interface AskWorkflow {
  invoke(input: AskWorkflowInput): Promise<AskWorkflowResult>;
}