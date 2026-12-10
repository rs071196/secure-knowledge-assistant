import { describe, expect, it } from "vitest";

import { testApiKeys } from "../api/test-env.js";
import { findByCorrelationId, serializedLogText } from "./query.js";
import { serializeAuditRecord } from "./serialize.js";
import { createInMemoryAuditService } from "./service.js";
import { sanitizeAuditQuery } from "./sanitize.js";
import { AUDIT_RECORD_KEYS } from "./types.js";

describe("sanitizeAuditQuery", () => {
  it("redacts key-like substrings and truncates long queries", () => {
    const redacted = sanitizeAuditQuery("token hr_key-secret and finance_key_abc");
    expect(redacted).toContain("[redacted_key]");
    expect(redacted).not.toContain("hr_key-secret");

    const long = "x".repeat(600);
    const truncated = sanitizeAuditQuery(long);
    expect(truncated?.length).toBeLessThanOrEqual(501);
  });

  it("drops queries that resemble restricted chunk payloads", () => {
    const dropped = sanitizeAuditQuery(
      '{"body":"Employees receive confidential salary bands","chunk_id":"hr-1"}',
    );
    expect(dropped).toBeNull();
  });
});

describe("centralized audit logging", () => {
  it("records only mandated fields with correlation id", async () => {
    const audit = createInMemoryAuditService();
    await audit.record({
      team: "hr",
      endpoint: "search_knowledge",
      query: "leave policy",
      outcome: "ok",
      correlationId: "corr-1",
    });

    expect(audit.records).toHaveLength(1);
    const entry = audit.records[0];
    expect(entry?.correlationId).toBe("corr-1");
    expect(Object.keys(entry ?? {}).sort()).toEqual([...AUDIT_RECORD_KEYS].sort());
  });

  it("never serializes raw API keys or bearer credentials", async () => {
    const audit = createInMemoryAuditService();
    const secret = testApiKeys.HR_API_KEY;
    await audit.record({
      team: "hr",
      endpoint: "ask",
      query: `Bearer ${secret} what is leave`,
      outcome: "answered",
      correlationId: "corr-2",
    });

    const text = serializedLogText(audit);
    expect(text).not.toContain(secret);
    expect(text).not.toMatch(/Bearer\s+hr_key/i);
    expect(findByCorrelationId(audit, "corr-2")).toHaveLength(1);
  });

  it("records auth failures without credential material", async () => {
    const audit = createInMemoryAuditService();
    await audit.record({
      team: null,
      endpoint: "mcp_http",
      query: null,
      outcome: "unauthorized",
      correlationId: "corr-3",
    });

    const record = audit.records[0];
    expect(record).toBeDefined();
    if (!record) {
      throw new Error("expected audit record");
    }
    const line = serializeAuditRecord(record);
    expect(line).not.toContain("Bearer");
    expect(line).not.toContain(testApiKeys.GENERAL_API_KEY);
    expect((JSON.parse(line) as { outcome: string }).outcome).toBe("unauthorized");
  });

  it("redacts secrets during JSON serialization", () => {
    const line = serializeAuditRecord({
      timestamp: "2026-01-01T00:00:00.000Z",
      team: "finance",
      endpoint: "search_knowledge",
      query: "finance_key-route-test leaked",
      outcome: "ok",
      correlationId: "corr-4",
    });
    expect(line).not.toContain("finance_key-route-test");
    expect(line).toContain("[redacted]");
  });
});