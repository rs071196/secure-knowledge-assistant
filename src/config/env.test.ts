import { describe, expect, it } from "vitest";

import { ConfigError } from "../shared/errors.js";
import { loadEnv } from "./env.js";

const baseEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  PORT: "8000",
  LOG_LEVEL: "silent",
};

describe("loadEnv", () => {
  it("parses defaults and coerces numeric ports", () => {
    const env = loadEnv({ ...baseEnv });

    expect(env.PORT).toBe(8000);
    expect(env.MCP_PORT).toBe(8001);
    expect(env.CHUNK_MODE).toBe("subsection");
    expect(env.QDRANT_COLLECTION).toBe("knowledge_chunks");
    expect(env.RETRIEVAL_TOP_K).toBe(20);
    expect(env.RRF_K).toBe(60);
    expect(env.RETRIEVAL_RERANK_ENABLED).toBe(false);
    expect(env.LLM_BASE_URL).toBe("http://127.0.0.1:11434/v1");
    expect(env.LLM_MODEL).toBe("llama3.2");
    expect(env.EMBEDDING_MODEL).toBe("nomic-embed-text");
    expect(env.LLM_API_KEY).toBe("ollama");
  });

  it("throws ConfigError for invalid values", () => {
    expect(() =>
      loadEnv({
        ...baseEnv,
        PORT: "not-a-port",
      }),
    ).toThrow(ConfigError);
  });

  it("rejects Docker-only SQLITE_PATH when not in a container", () => {
    expect(() =>
      loadEnv({
        ...baseEnv,
        SQLITE_PATH: "/app/storage/metadata.db",
      }),
    ).toThrow(ConfigError);
  });

  it("defaults empty LLM_API_KEY to ollama", () => {
    const env = loadEnv({
      ...baseEnv,
      LLM_API_KEY: "",
    });
    expect(env.LLM_API_KEY).toBe("ollama");
  });

  it("ignores unrelated process environment keys", () => {
    const env = loadEnv({
      ...baseEnv,
      PATH: "/usr/bin",
      UNKNOWN_FLAG: "1",
    });

    expect(env.PORT).toBe(8000);
  });
});