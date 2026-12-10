import type { AuditRecord } from "./types.js";
import { AUDIT_RECORD_KEYS } from "./types.js";

const SECRET_JSON_VALUE =
  /Bearer\s+[A-Za-z0-9._~+/=-]+|(?:hr|finance|general|revoked)_[a-z0-9_-]+/gi;

/**
 * JSON serialization that only emits known audit fields and strips secret-like tokens.
 */
export function serializeAuditRecord(record: AuditRecord): string {
  const payload: Record<string, unknown> = {};
  for (const key of AUDIT_RECORD_KEYS) {
    const value = record[key];
    if (key === "query" && typeof value === "string") {
      payload[key] = value.replace(SECRET_JSON_VALUE, "[redacted]");
      continue;
    }
    payload[key] = value;
  }
  return JSON.stringify(payload);
}

export function parseAuditRecordLine(line: string): AuditRecord {
  const parsed = JSON.parse(line) as unknown;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid audit record line");
  }
  const record = parsed as Record<string, unknown>;
  for (const key of AUDIT_RECORD_KEYS) {
    if (!(key in record)) {
      throw new Error(`Audit record missing field: ${key}`);
    }
  }
  return record as unknown as AuditRecord;
}