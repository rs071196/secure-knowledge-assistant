import type { Team } from "../shared/types.js";

/** REST route or MCP tool identifier. */
export type AuditEndpoint =
  | "ask"
  | "health"
  | "ready"
  | "search_knowledge"
  | "get_document_section"
  | "list_sources"
  | "mcp_http";

/** @deprecated Use AuditEndpoint */
export type AuditTool = AuditEndpoint;

export type AuditOutcome =
  | "answered"
  | "refused"
  | "ok"
  | "not_ready"
  | "not_found"
  | "error"
  | "unauthorized";

export interface AuditRecord {
  timestamp: string;
  team: Team | null;
  endpoint: AuditEndpoint;
  query: string | null;
  outcome: AuditOutcome;
  correlationId: string;
}

export type AuditEventInput = Omit<AuditRecord, "timestamp">;

export const AUDIT_RECORD_KEYS = [
  "timestamp",
  "team",
  "endpoint",
  "query",
  "outcome",
  "correlationId",
] as const satisfies ReadonlyArray<keyof AuditRecord>;