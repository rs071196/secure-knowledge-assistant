import { AsyncLocalStorage } from "node:async_hooks";

import type { AuthenticatedPrincipal } from "../shared/types.js";

export interface McpRequestContext {
  principal: AuthenticatedPrincipal;
  correlationId: string;
}

const requestContextStorage = new AsyncLocalStorage<McpRequestContext>();

export function runWithMcpRequestContext<T>(
  context: McpRequestContext,
  fn: () => T,
): T {
  return requestContextStorage.run(context, fn);
}

export function runWithMcpRequestContextAsync<T>(
  context: McpRequestContext,
  fn: () => Promise<T>,
): Promise<T> {
  return requestContextStorage.run(context, fn);
}

export function getMcpRequestContext(): McpRequestContext {
  const context = requestContextStorage.getStore();
  if (!context) {
    throw new Error("MCP request context is not available");
  }
  return context;
}

export function getRequestPrincipal(): AuthenticatedPrincipal {
  return getMcpRequestContext().principal;
}

export function getRequestCorrelationId(): string {
  return getMcpRequestContext().correlationId;
}