import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { AuditService } from "../audit/service.js";
import type { AuditEndpoint, AuditOutcome } from "../audit/types.js";
import { KnowledgeNotFoundError } from "../knowledge/errors.js";
import type { KnowledgeService } from "../knowledge/knowledge-service.js";
import {
  getDocumentSectionInputSchema,
  listSourcesInputSchema,
  rejectUnauthorizedIdentityFields,
  searchKnowledgeInputSchema,
} from "./schemas.js";
import { mcpJsonResult, mcpNotFoundResult, mcpToolError } from "./responses.js";
import { getRequestCorrelationId, getRequestPrincipal } from "./request-context.js";

export interface RegisterKnowledgeToolsOptions {
  knowledgeService: KnowledgeService;
  auditLogger: AuditService;
}

function auditQueryForEndpoint(
  endpoint: AuditEndpoint,
  args: Record<string, unknown>,
): string | null {
  if (endpoint === "search_knowledge" && typeof args.query === "string") {
    return args.query;
  }
  if (
    endpoint === "get_document_section" &&
    typeof args.doc_id === "string" &&
    typeof args.section_id === "string"
  ) {
    return `${args.doc_id}:${args.section_id}`;
  }
  return null;
}

async function recordToolAudit(
  auditLogger: AuditService,
  endpoint: AuditEndpoint,
  query: string | null,
  outcome: AuditOutcome,
): Promise<void> {
  const principal = getRequestPrincipal();
  await auditLogger.record({
    team: principal.team,
    endpoint,
    query,
    outcome,
    correlationId: getRequestCorrelationId(),
  });
}

export function registerKnowledgeTools(
  server: McpServer,
  options: RegisterKnowledgeToolsOptions,
): void {
  const { knowledgeService, auditLogger } = options;

  server.registerTool(
    "search_knowledge",
    {
      description:
        "Search authorized policy documents for relevant sections (team ACL enforced server-side).",
      inputSchema: searchKnowledgeInputSchema.shape,
    },
    async (args) => {
      const endpoint: AuditEndpoint = "search_knowledge";
      if (!rejectUnauthorizedIdentityFields(args).ok) {
        await recordToolAudit(
          auditLogger,
          endpoint,
          auditQueryForEndpoint(endpoint, args),
          "error",
        );
        return mcpToolError("Invalid tool arguments");
      }

      const principal = getRequestPrincipal();
      try {
        const results = await knowledgeService.searchKnowledge(principal, args.query);
        await recordToolAudit(auditLogger, endpoint, args.query, "ok");

        return mcpJsonResult({
          results: results.map((item) => ({
            citation: item.citation,
            body: item.body,
            score: item.score,
          })),
        });
      } catch {
        await recordToolAudit(auditLogger, endpoint, args.query, "error");
        return mcpToolError("Tool execution failed");
      }
    },
  );

  server.registerTool(
    "get_document_section",
    {
      description:
        "Fetch a document section by id when authorized; restricted sections are indistinguishable from missing.",
      inputSchema: getDocumentSectionInputSchema.shape,
    },
    async (args) => {
      const endpoint: AuditEndpoint = "get_document_section";
      const lookupQuery = auditQueryForEndpoint(endpoint, args);
      if (!rejectUnauthorizedIdentityFields(args).ok) {
        await recordToolAudit(auditLogger, endpoint, lookupQuery, "error");
        return mcpToolError("Invalid tool arguments");
      }

      const principal = getRequestPrincipal();
      try {
        const section = await knowledgeService.getDocumentSection(
          principal,
          args.doc_id,
          args.section_id,
        );
        await recordToolAudit(auditLogger, endpoint, lookupQuery, "ok");
        return mcpJsonResult({
          citation: section.citation,
          body: section.body,
        });
      } catch (error) {
        if (error instanceof KnowledgeNotFoundError) {
          await recordToolAudit(auditLogger, endpoint, lookupQuery, "not_found");
          return mcpNotFoundResult();
        }
        await recordToolAudit(auditLogger, endpoint, lookupQuery, "error");
        return mcpToolError("Tool execution failed");
      }
    },
  );

  server.registerTool(
    "list_sources",
    {
      description: "List document titles visible to the authenticated team.",
      inputSchema: listSourcesInputSchema.shape,
    },
    async (args) => {
      const endpoint: AuditEndpoint = "list_sources";
      if (!rejectUnauthorizedIdentityFields(args).ok) {
        await recordToolAudit(auditLogger, endpoint, null, "error");
        return mcpToolError("Invalid tool arguments");
      }

      const principal = getRequestPrincipal();
      try {
        const sources = await knowledgeService.listSources(principal);
        await recordToolAudit(auditLogger, endpoint, null, "ok");
        return mcpJsonResult({ sources });
      } catch {
        await recordToolAudit(auditLogger, endpoint, null, "error");
        return mcpToolError("Tool execution failed");
      }
    },
  );
}