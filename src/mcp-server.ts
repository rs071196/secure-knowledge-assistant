import "./shared/ensure-runtime.js";
import "dotenv/config";

import { createAuditServiceFromEnv } from "./audit/logger.js";
import { loadEnv } from "./config/env.js";
import { createKnowledgeServiceFromEnv } from "./knowledge/create-knowledge-service.js";
import { startMcpHttpServer } from "./mcp/http-server.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const auditLogger = createAuditServiceFromEnv(env);
  const knowledgeService = createKnowledgeServiceFromEnv(env);

  const mcp = await startMcpHttpServer({
    env,
    knowledgeService,
    auditLogger,
  });

  console.info(
  JSON.stringify({
      event: "mcp_listening",
      url: mcp.url.toString(),
      transport: "streamable-http",
      auth: "X-API-Key or Authorization: Bearer",
    }),
  );

  const shutdown = async (): Promise<void> => {
    await mcp.close();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});