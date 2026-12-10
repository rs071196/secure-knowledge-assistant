import { describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { ConfigError } from "../shared/errors.js";
import { createEmbeddingService } from "./embeddings.js";

describe("createEmbeddingService", () => {
  it("requires LLM_API_KEY for ingestion embeddings", async () => {
    const env = {
      ...loadEnv({
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      }),
      LLM_API_KEY: "",
    };

    expect(() => createEmbeddingService(env, { requireApiKey: true })).toThrow(
      ConfigError,
    );

    const runtime = createEmbeddingService(env);
    expect(runtime.modelName).toBe(env.EMBEDDING_MODEL);
    await expect(runtime.embedQuery("test")).rejects.toBeInstanceOf(ConfigError);
  });
});