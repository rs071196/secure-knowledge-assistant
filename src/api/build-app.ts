import Fastify, { type FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";

import "../shared/fastify-request.js";

import { createAskWorkflowFromEnv } from "../agent/create-ask-workflow.js";
import type { AskWorkflow } from "../agent/types.js";
import { createAuditServiceFromEnv, type AuditLogger } from "../audit/logger.js";
import { correlationIdFromHeader, createCorrelationId } from "../audit/correlation.js";
import { ApiKeyStore } from "../auth/key-store.js";
import type { Env } from "../config/env.js";
import { loadEnv } from "../config/env.js";
import { registerAuditHook } from "./audit-hook.js";
import { registerErrorHandler } from "./errors.js";
import { DefaultReadinessProbe, type ReadinessProbe } from "./readiness.js";
import { registerAskRoute } from "./routes/ask.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerReadyRoute } from "./routes/ready.js";

export type BuildAppOptions = {
  env?: Env;
  keyStore?: ApiKeyStore;
  askWorkflow?: AskWorkflow;
  auditLogger?: AuditLogger;
  readinessProbe?: ReadinessProbe;
};

export async function buildApp(
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv();
  const keyStore = options.keyStore ?? ApiKeyStore.fromEnv(env);
  const askWorkflow = options.askWorkflow ?? createAskWorkflowFromEnv(env);
  const auditLogger = options.auditLogger ?? createAuditServiceFromEnv(env);
  const readinessProbe =
    options.readinessProbe ?? new DefaultReadinessProbe(env);

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
    bodyLimit: env.ASK_BODY_LIMIT_BYTES,
  });

  registerErrorHandler(app);

  app.addHook("onRequest", async (request) => {
    request.correlationId =
      correlationIdFromHeader(request.headers["x-correlation-id"]) ??
      createCorrelationId();
  });

  await app.register(rateLimit, {
    global: false,
  });

  await app.register(
    async (scoped) => {
      await scoped.register(rateLimit, {
        max: env.RATE_LIMIT_MAX,
        timeWindow: env.RATE_LIMIT_TIME_WINDOW_MS,
        keyGenerator: (request) =>
          request.principal?.keyId ?? request.ip,
        errorResponseBuilder: () => ({
          error: "Too many requests",
        }),
      });

      registerAskRoute(scoped, askWorkflow, keyStore);
    },
    { prefix: "" },
  );

  registerHealthRoute(app);
  registerReadyRoute(app, readinessProbe);
  registerAuditHook(app, auditLogger);

  return app;
}