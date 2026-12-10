import type { FastifyReply, FastifyRequest } from "fastify";

import "../shared/fastify-request.js";
import { AuthError } from "../shared/errors.js";
import { extractApiKeyFromHeaders } from "./credentials.js";
import type { ApiKeyStore } from "./key-store.js";

export function createRequireAuth(keyStore: ApiKeyStore) {
  return async function requireAuth(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    try {
      const rawKey = extractApiKeyFromHeaders(request.headers);
      request.principal = keyStore.authenticate(rawKey);
    } catch (error) {
      if (error instanceof AuthError) {
        request.auditMeta = {
          endpoint: "ask",
          outcome: "unauthorized",
          query: null,
        };
        await reply.code(401).send({ error: "Unauthorized" });
        return;
      }
      throw error;
    }
  };
}