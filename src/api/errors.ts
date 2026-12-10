import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";

import { AppError, AuthError } from "../shared/errors.js";

export function registerErrorHandler(app: {
  setErrorHandler: (
    handler: (
      error: FastifyError,
      request: FastifyRequest,
      reply: FastifyReply,
    ) => Promise<void> | void,
  ) => void;
}): void {
  app.setErrorHandler(async (error, request, reply) => {
    if (error instanceof AuthError || error.statusCode === 401) {
      request.auditMeta = {
        endpoint: inferEndpointFromUrl(request.url),
        outcome: "unauthorized",
        query: null,
      };
      if (!reply.sent) {
        await reply.code(401).send({ error: "Unauthorized" });
      }
      return;
    }

    if (error instanceof AppError) {
      request.auditMeta = {
        endpoint: inferEndpointFromUrl(request.url),
        outcome: "error",
        query: null,
      };
      if (!reply.sent) {
        await reply
          .code(error.statusCode)
          .send({ error: clientSafeMessage(error.statusCode) });
      }
      return;
    }

    if (error.statusCode === 429) {
      request.auditMeta = {
        endpoint: inferEndpointFromUrl(request.url),
        outcome: "error",
        query: null,
      };
      if (!reply.sent) {
        await reply.code(429).send({ error: "Too many requests" });
      }
      return;
    }

    if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
      request.auditMeta = {
        endpoint: inferEndpointFromUrl(request.url),
        outcome: "error",
        query: null,
      };
      if (!reply.sent) {
        await reply.code(415).send({ error: "Unsupported media type" });
      }
      return;
    }

    if (
      error.code === "FST_ERR_CTP_BODY_TOO_LARGE" ||
      error.statusCode === 413
    ) {
      request.auditMeta = {
        endpoint: inferEndpointFromUrl(request.url),
        outcome: "error",
        query: null,
      };
      if (!reply.sent) {
        await reply.code(413).send({ error: "Request entity too large" });
      }
      return;
    }

    if (error.code === "FST_ERR_CTP_EMPTY_JSON_BODY") {
      request.auditMeta = {
        endpoint: inferEndpointFromUrl(request.url),
        outcome: "error",
        query: null,
      };
      if (!reply.sent) {
        await reply.code(400).send({ error: "Invalid request body" });
      }
      return;
    }

    request.log.error({ err: error }, "unhandled request error");
    request.auditMeta = {
      endpoint: inferEndpointFromUrl(request.url),
      outcome: "error",
      query: null,
    };
    if (!reply.sent) {
      await reply.code(500).send({ error: "Internal server error" });
    }
  });
}

function inferEndpointFromUrl(url: string): "ask" | "health" | "ready" {
  if (url.startsWith("/ask")) {
    return "ask";
  }
  if (url.startsWith("/ready")) {
    return "ready";
  }
  return "health";
}

function clientSafeMessage(statusCode: number): string {
  if (statusCode >= 500) {
    return "Internal server error";
  }
  if (statusCode === 400) {
    return "Bad request";
  }
  return "Request failed";
}