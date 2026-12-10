import type { AuditOutcome } from "../audit/types.js";
import type { AuthenticatedPrincipal } from "./types.js";

export interface RequestAuditMeta {
  endpoint: "ask" | "health" | "ready";
  query?: string | null;
  outcome: AuditOutcome;
}

declare module "fastify" {
  interface FastifyRequest {
    principal?: AuthenticatedPrincipal;
    correlationId: string;
    auditMeta?: RequestAuditMeta;
  }
}