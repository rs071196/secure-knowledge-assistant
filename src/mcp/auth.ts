import type { IncomingHttpHeaders } from "node:http";

import type { ApiKeyStore } from "../auth/key-store.js";
import { extractApiKeyFromHeaders } from "../auth/credentials.js";
import { AuthError } from "../shared/errors.js";
import type { AuthenticatedPrincipal } from "../shared/types.js";

function normalizeHeaders(
  headers: IncomingHttpHeaders,
): Record<string, string | string[] | undefined> {
  const normalized: Record<string, string | string[] | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) {
      normalized[key] = value;
    }
  }
  return normalized;
}

export function authenticateMcpRequest(
  keyStore: ApiKeyStore,
  headers: IncomingHttpHeaders,
): AuthenticatedPrincipal {
  try {
    return keyStore.authenticate(extractApiKeyFromHeaders(normalizeHeaders(headers)));
  } catch (error) {
    if (error instanceof AuthError) {
      throw error;
    }
    throw error;
  }
}