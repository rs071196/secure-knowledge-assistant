import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { AuditService } from "../audit/service.js";
import type { KnowledgeService } from "../knowledge/knowledge-service.js";
import { registerKnowledgeTools } from "./register-knowledge-tools.js";

const SERVER_INSTRUCTIONS = [
  "Secure Knowledge Assistant MCP server.",
  "Authenticate every HTTP request with the same API keys as REST:",
  "  - Header X-API-Key: <key>",
  "  - or Authorization: Bearer <key>",
  "Team identity is derived from the API key only; never send team in tool arguments.",
].join("\n");

export interface CreateMcpServerOptions {
  knowledgeService: KnowledgeService;
  auditLogger: AuditService;
}

export function createKnowledgeMcpServer(
  options: CreateMcpServerOptions,
): McpServer {
  const server = new McpServer(
    {
      name: "secure-knowledge-assistant",
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
      },
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  registerKnowledgeTools(server, {
    knowledgeService: options.knowledgeService,
    auditLogger: options.auditLogger,
  });

  return server;
}