import type { FastifyInstance } from "fastify";

import type { ReadinessProbe } from "../readiness.js";
import type { ReadyResponse } from "../types.js";

export function registerReadyRoute(
  app: FastifyInstance,
  readinessProbe: ReadinessProbe,
): void {
  app.get("/ready", async (request, reply) => {
    const result = await readinessProbe.check();
    const body: ReadyResponse = {
      status: result.ready ? "ready" : "not_ready",
      checks: result.checks,
      timestamp: new Date().toISOString(),
    };

    request.auditMeta = {
      endpoint: "ready",
      outcome: result.ready ? "ok" : "not_ready",
      query: null,
    };

    return reply.code(result.ready ? 200 : 503).send(body);
  });
}