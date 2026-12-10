import type { KnowledgeCitation } from "../knowledge/types.js";
import type { AskOutcome } from "../agent/types.js";
import type { AuditOutcome } from "../audit/types.js";

export interface AskResponse {
  answer: string;
  citations: KnowledgeCitation[];
}

export interface ReadyResponse {
  status: "ready" | "not_ready";
  checks: Record<string, boolean>;
  timestamp: string;
}

export interface ApiErrorBody {
  error: string;
}

export function askOutcomeToAudit(outcome: AskOutcome): AuditOutcome {
  return outcome === "answered" ? "answered" : "refused";
}