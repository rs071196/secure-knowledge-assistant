import "./shared/ensure-runtime.js";
import "dotenv/config";

import { buildApp } from "./app.js";
import { createAuditServiceFromEnv } from "./audit/logger.js";
import { loadEnv } from "./config/env.js";
import { createAskWorkflowFromEnv } from "./agent/create-ask-workflow.js";
import { createKnowledgeServiceFromEnv } from "./knowledge/create-knowledge-service.js";
import { startMcpHttpServer } from "./mcp/http-server.js";

const SHUTDOWN_SIGNALS: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

async function main(): Promise<void> {
  const env = loadEnv();
  const auditLogger = createAuditServiceFromEnv(env);
  const knowledgeService = createKnowledgeServiceFromEnv(env);
  const askWorkflow = createAskWorkflowFromEnv(env);

  const app = await buildApp({
    env,
    auditLogger,
    askWorkflow,
  });

  const mcp = await startMcpHttpServer({
    env,
    knowledgeService,
    auditLogger,
  });

  let shuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, "graceful shutdown started");

    try {
      await Promise.all([app.close(), mcp.close()]);
      app.log.info("application stopped");
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "error during shutdown");
      process.exit(1);
    }
  };

  for (const signal of SHUTDOWN_SIGNALS) {
    process.on(signal, () => {
      void shutdown(signal);
    });
  }

  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  app.log.info(
    {
      restPort: env.PORT,
      mcpPort: env.MCP_PORT,
      mcpPath: "/mcp",
      nodeEnv: env.NODE_ENV,
    },
    "application listening",
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});