import type { FastifyInstance } from "fastify";

import type { AuditService } from "../audit/service.js";
import type { AuditEndpoint } from "../audit/types.js";

function endpointFromMeta(
  endpoint: AuditEndpoint | undefined,
  url: string,
): AuditEndpoint {
  if (endpoint) {
    return endpoint;
  }
  if (url.startsWith("/ask")) {
    return "ask";
  }
  if (url.startsWith("/ready")) {
    return "ready";
  }
  return "health";
}

export function registerAuditHook(app: FastifyInstance, audit: AuditService): void {
  app.addHook("onResponse", async (request, reply) => {
    const meta = request.auditMeta;
    const outcome =
      meta?.outcome ??
      (reply.statusCode >= 500
        ? "error"
        : reply.statusCode === 401
          ? "unauthorized"
          : "ok");

    await audit.record({
      team: request.principal?.team ?? null,
      endpoint: endpointFromMeta(meta?.endpoint, request.url),
      query: meta?.query ?? null,
      outcome,
      correlationId: request.correlationId,
    });
  });
}