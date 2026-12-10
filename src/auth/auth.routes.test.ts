import { afterEach, describe, expect, it } from "vitest";

import type { AskWorkflow } from "../agent/types.js";
import { buildApp } from "../api/build-app.js";
import { StaticReadinessProbe } from "../api/readiness.js";
import { buildTestEnv, testApiKeys } from "../api/test-env.js";

const stubWorkflow: AskWorkflow = {
  invoke() {
    return Promise.resolve({
      answer: "stub",
      citations: [],
      outcome: "answered",
    });
  },
};

describe("POST /ask authentication", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("returns 401 without credentials", async () => {
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: stubWorkflow,
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/ask",
      payload: { question: "What are office hours?" },
    });
    expect(response.statusCode).toBe(401);
  });

  it("returns 401 for revoked key", async () => {
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: stubWorkflow,
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.REVOKED_API_KEY },
      payload: { question: "test" },
    });
    expect(response.statusCode).toBe(401);
  });

  it("rejects team override in body", async () => {
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: stubWorkflow,
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { authorization: `Bearer ${testApiKeys.GENERAL_API_KEY}` },
      payload: {
        question: "test",
        team: "hr",
      },
    });
    expect(response.statusCode).toBe(400);
  });

  it("authenticates general key and reaches handler", async () => {
    app = await buildApp({
      env: buildTestEnv(),
      askWorkflow: stubWorkflow,
      readinessProbe: new StaticReadinessProbe({ ready: true, checks: {} }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/ask",
      headers: { "x-api-key": testApiKeys.GENERAL_API_KEY },
      payload: { question: "test" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ answer: string }>().answer).toBe("stub");
  });
});