import { serializeAuditRecord } from "./serialize.js";
import type { AuditEndpoint, AuditRecord } from "./types.js";

export interface QueryableAuditLog {
  readonly records: readonly AuditRecord[];
}

export function findByCorrelationId(
  log: QueryableAuditLog,
  correlationId: string,
): AuditRecord[] {
  return log.records.filter((entry) => entry.correlationId === correlationId);
}

export function findByEndpoint(
  log: QueryableAuditLog,
  endpoint: AuditEndpoint,
): AuditRecord[] {
  return log.records.filter((entry) => entry.endpoint === endpoint);
}

export function serializedRecords(log: QueryableAuditLog): string[] {
  return log.records.map((record) => serializeAuditRecord(record));
}

export function serializedLogText(log: QueryableAuditLog): string {
  return serializedRecords(log).join("\n");
}