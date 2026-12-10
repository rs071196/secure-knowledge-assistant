/**
 * Centralized audit logging entrypoints.
 */
import { AuditService, createInMemoryAuditService } from "./service.js";

export type { AuditSink } from "./service.js";
export {
  AuditService,
  createAuditEventInput,
  createInMemoryAuditService,
  InMemoryAuditSink,
  JsonlFileAuditSink,
} from "./service.js";
export type { AuditEventInput, AuditRecord } from "./types.js";
export { findByCorrelationId, findByEndpoint, serializedLogText } from "./query.js";

export type AuditLogger = AuditService;

export function createAuditServiceFromEnv(
  env: Parameters<typeof AuditService.fromEnv>[0],
  options?: Parameters<typeof AuditService.fromEnv>[1],
): AuditService {
  return AuditService.fromEnv(env, options);
}

/** @deprecated Use createInMemoryAuditService() */
export function InMemoryAuditLogger(): ReturnType<typeof createInMemoryAuditService> {
  return createInMemoryAuditService();
}

/** @deprecated Use createAuditServiceFromEnv */
export const JsonlAuditLogger = {
  fromEnv: createAuditServiceFromEnv,
};