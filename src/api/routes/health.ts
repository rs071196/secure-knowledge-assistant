import type { FastifyInstance } from "fastify";

import type { HealthResponse } from "../../shared/types.js";

export function registerHealthRoute(app: FastifyInstance): void {
  app.get("/health", async (request, reply) => {
    const body: HealthResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
    request.auditMeta = { endpoint: "health", outcome: "ok", query: null };
    return reply.code(200).send(body);
  });
}