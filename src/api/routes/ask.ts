import type { FastifyInstance } from "fastify";

import type { AskWorkflow } from "../../agent/types.js";
import { createRequireAuth } from "../../auth/fastify.js";
import type { ApiKeyStore } from "../../auth/key-store.js";
import { askBodySchema } from "../schemas.js";
import { askOutcomeToAudit, type AskResponse } from "../types.js";

export function registerAskRoute(
  app: FastifyInstance,
  askWorkflow: AskWorkflow,
  keyStore: ApiKeyStore,
): void {
  const requireAuth = createRequireAuth(keyStore);

  app.post(
    "/ask",
    {
      preHandler: (request, reply) => requireAuth(request, reply),
    },
    async (request, reply) => {
      const parsed = askBodySchema.safeParse(request.body);
      if (!parsed.success) {
        request.auditMeta = {
          endpoint: "ask",
          outcome: "error",
          query: null,
        };
        return reply.code(400).send({ error: "Invalid request body" });
      }

      const principal = request.principal;
      if (!principal) {
        request.auditMeta = {
          endpoint: "ask",
          outcome: "unauthorized",
          query: parsed.data.question,
        };
        return reply.code(401).send({ error: "Unauthorized" });
      }

      try {
        const result = await askWorkflow.invoke({
          question: parsed.data.question,
          principal,
        });

        const body: AskResponse = {
          answer: result.answer,
          citations: result.citations,
        };

        request.auditMeta = {
          endpoint: "ask",
          outcome: askOutcomeToAudit(result.outcome),
          query: parsed.data.question,
        };

        return await reply.code(200).send(body);
      } catch (error) {
        request.log.error({ err: error, keyId: principal.keyId }, "ask failed");
        request.auditMeta = {
          endpoint: "ask",
          outcome: "error",
          query: parsed.data.question,
        };
        return reply.code(500).send({ error: "Internal server error" });
      }
    },
  );
}