import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { correlationIdFromHeader, createCorrelationId } from "../audit/correlation.js";
import type { AuditService } from "../audit/service.js";
import { ApiKeyStore } from "../auth/key-store.js";
import type { Env } from "../config/env.js";
import { AuthError } from "../shared/errors.js";
import type { KnowledgeService } from "../knowledge/knowledge-service.js";
import { authenticateMcpRequest } from "./auth.js";
import { createKnowledgeMcpServer } from "./create-mcp-server.js";
import { runWithMcpRequestContextAsync } from "./request-context.js";

export interface McpHttpServerOptions {
  env: Env;
  keyStore?: ApiKeyStore;
  knowledgeService: KnowledgeService;
  auditLogger: AuditService;
}

export interface McpHttpServer {
  server: http.Server;
  url: URL;
  close(): Promise<void>;
}

const MCP_PATH = "/mcp";

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    req.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (raw.length === 0) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw) as unknown);
      } catch (error: unknown) {
        reject(error instanceof Error ? error : new Error("Invalid JSON body"));
      }
    });
    req.on("error", (error) => {
      reject(error);
    });
  });
}

function writeJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

export async function startMcpHttpServer(
  options: McpHttpServerOptions,
): Promise<McpHttpServer> {
  const keyStore = options.keyStore ?? ApiKeyStore.fromEnv(options.env);
  const knowledgeService = options.knowledgeService;
  const auditLogger = options.auditLogger;

  const httpServer = http.createServer((req, res) => {
    void handleMcpHttpRequest(req, res, {
      keyStore,
      knowledgeService,
      auditLogger,
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(options.env.MCP_PORT, "0.0.0.0", () => {
      resolve();
    });
  });

  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind MCP HTTP server");
  }

  const url = new URL(`http://127.0.0.1:${String(address.port)}${MCP_PATH}`);

  return {
    server: httpServer,
    url,
    close: () =>
      new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  };
}

async function handleMcpHttpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: {
    keyStore: ApiKeyStore;
    knowledgeService: KnowledgeService;
    auditLogger: AuditService;
  },
): Promise<void> {
  const path = req.url?.split("?")[0];
  if (path !== MCP_PATH) {
    writeJson(res, 404, { error: "Not found" });
    return;
  }

  const correlationId =
    correlationIdFromHeader(req.headers["x-correlation-id"]) ?? createCorrelationId();

  let principal;
  try {
    principal = authenticateMcpRequest(deps.keyStore, req.headers);
  } catch (error) {
    if (error instanceof AuthError) {
      await deps.auditLogger.record({
        team: null,
        endpoint: "mcp_http",
        query: null,
        outcome: "unauthorized",
        correlationId,
      });
      writeJson(res, 401, { error: "Unauthorized" });
      return;
    }
    writeJson(res, 500, { error: "Internal server error" });
    return;
  }

  if (req.method !== "POST") {
    writeJson(res, 405, { error: "Method not allowed" });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    await runWithMcpRequestContextAsync({ principal, correlationId }, async () => {
      const mcpServer = createKnowledgeMcpServer({
        knowledgeService: deps.knowledgeService,
        auditLogger: deps.auditLogger,
      });
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, body);
      res.on("close", () => {
        void transport.close();
        void mcpServer.close();
      });
    });
  } catch {
    if (!res.headersSent) {
      writeJson(res, 500, { error: "Internal server error" });
    }
  }
}