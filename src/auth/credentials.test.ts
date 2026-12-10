import { describe, expect, it } from "vitest";

import { extractApiKeyFromHeaders } from "./credentials.js";

describe("extractApiKeyFromHeaders", () => {
  it("reads x-api-key header", () => {
    expect(
      extractApiKeyFromHeaders({ "x-api-key": "  hr_key-test  " }),
    ).toBe("hr_key-test");
  });

  it("reads Bearer authorization header", () => {
    expect(
      extractApiKeyFromHeaders({ authorization: "Bearer general_key-test" }),
    ).toBe("general_key-test");
  });

  it("ignores unrelated headers", () => {
    expect(
      extractApiKeyFromHeaders({
        "x-team": "hr",
        team: "finance",
      }),
    ).toBeUndefined();
  });
});