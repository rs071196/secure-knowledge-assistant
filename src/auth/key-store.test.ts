import { describe, expect, it } from "vitest";

import { AuthError } from "../shared/errors.js";
import { ApiKeyStore } from "./key-store.js";

const testKeys = {
  HR_API_KEY: "hr_key-test-secret-value",
  FINANCE_API_KEY: "finance_key-test-secret-value",
  GENERAL_API_KEY: "general_key-test-secret-value",
  REVOKED_API_KEY: "revoked_key-test-secret-value",
};

function createStore(): ApiKeyStore {
  return ApiKeyStore.fromEnv(testKeys);
}

describe("ApiKeyStore.authenticate", () => {
  it("authenticates hr, finance, and general keys", () => {
    const store = createStore();

    expect(store.authenticate(testKeys.HR_API_KEY).team).toBe("hr");
    expect(store.authenticate(testKeys.FINANCE_API_KEY).team).toBe("finance");
    expect(store.authenticate(testKeys.GENERAL_API_KEY).team).toBe("general");
  });

  it("builds principals with server-derived ACL", () => {
    const store = createStore();
    const principal = store.authenticate(testKeys.HR_API_KEY);
    expect(principal.allowedDocTeams).toEqual(["hr", "all"]);
    expect(principal.keyId).toBe("hr");
  });

  it("rejects missing credentials", () => {
    const store = createStore();
    expect(() => store.authenticate(undefined)).toThrow(AuthError);
    expect(() => store.authenticate("   ")).toThrow(AuthError);
  });

  it("rejects unknown keys with AuthError", () => {
    const store = createStore();
    try {
      store.authenticate("unknown_key_value");
      expect.fail("expected AuthError");
    } catch (error) {
      expect(error).toBeInstanceOf(AuthError);
      expect((error as AuthError).statusCode).toBe(401);
    }
  });

  it("rejects revoked keys with AuthError", () => {
    const store = createStore();
    expect(() => store.authenticate(testKeys.REVOKED_API_KEY)).toThrow(AuthError);
  });
});