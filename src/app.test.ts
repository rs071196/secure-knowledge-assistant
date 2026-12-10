import { afterEach, describe, expect, it } from "vitest";

import type { AskWorkflow } from "./agent/types.js";
import { buildApp } from "./app.js";
import { createInMemoryAuditService } from "./audit/logger.js";
import { buildTestEnv } from "./api/test-env.js";
import { StaticReadinessProbe } from "./api/readiness.js";
import type { HealthResponse } from "./shared/types.js";

const stubWorkflow: AskWorkflow = {
  invoke() {
    return Promise.resolve({
      answer: "stub",
      citations: [],
      outcome: "answered",
    });
  },
};

describe("GET /health", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("returns ok status and audit entry", async () => {
    const audit = createInMemoryAuditService();
    app = await buildApp({
      env: buildTestEnv(),
      auditLogger: audit,
      askWorkflow: stubWorkflow,
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });

    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<HealthResponse>();
    expect(body.status).toBe("ok");
    expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0]?.endpoint).toBe("health");
    expect(audit.records[0]?.correlationId.length).toBeGreaterThan(0);
  });
});