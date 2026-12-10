import type { Env } from "../config/env.js";

export const testApiKeys = {
  HR_API_KEY: "hr_key-route-test",
  FINANCE_API_KEY: "finance_key-route-test",
  GENERAL_API_KEY: "general_key-route-test",
  REVOKED_API_KEY: "revoked_key-route-test",
} as const;

export function buildTestEnv(overrides: Partial<Env> = {}): Env {
  return {
    NODE_ENV: "test",
    PORT: 8000,
    MCP_PORT: 8001,
    LOG_LEVEL: "silent",
    LLM_API_KEY: "ollama",
    LLM_BASE_URL: "http://127.0.0.1:11434/v1",
    LLM_MODEL: "llama3.2",
    EMBEDDING_MODEL: "nomic-embed-text",
    QDRANT_URL: "http://127.0.0.1:6333",
    QDRANT_COLLECTION: "knowledge_chunks",
    SQLITE_PATH: "./storage/metadata.db",
    CHUNK_MODE: "subsection",
    DATA_DIR: "./data",
    AUDIT_LOG_PATH: "./logs/audit.jsonl",
    RETRIEVAL_TOP_K: 20,
    RERANK_TOP_K: 8,
    RRF_K: 60,
    RETRIEVAL_RERANK_ENABLED: false,
    ASK_BODY_LIMIT_BYTES: 16_384,
    RATE_LIMIT_MAX: 60,
    RATE_LIMIT_TIME_WINDOW_MS: 60_000,
    ...testApiKeys,
    ...overrides,
  };
}