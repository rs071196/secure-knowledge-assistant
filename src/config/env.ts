import fs from "node:fs";

import { z } from "zod";

import { ConfigError } from "../shared/errors.js";

const logLevelSchema = z.enum([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
]);

const chunkModeSchema = z.enum(["subsection", "chapter"]);

/** Dotenv often sets `KEY=`; treat as unset so Zod defaults apply. */
function blankToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(8000),
    MCP_PORT: z.coerce.number().int().min(1).max(65535).default(8001),
    LOG_LEVEL: logLevelSchema.default("info"),
    /** Placeholder is fine for Ollama (`ollama`); use a real secret for cloud APIs. */
    LLM_API_KEY: z.preprocess(
      blankToUndefined,
      z.string().min(1).default("ollama"),
    ),
    LLM_BASE_URL: z
      .string()
      .url()
      .default("http://127.0.0.1:11434/v1"),
    LLM_MODEL: z.string().min(1).default("llama3.2"),
    EMBEDDING_MODEL: z.string().min(1).default("nomic-embed-text"),
    QDRANT_URL: z.string().url().default("http://127.0.0.1:6333"),
    QDRANT_COLLECTION: z.string().min(1).default("knowledge_chunks"),
    SQLITE_PATH: z.string().min(1).default("./storage/metadata.db"),
    CHUNK_MODE: chunkModeSchema.default("subsection"),
    DATA_DIR: z.string().min(1).default("./data"),
    AUDIT_LOG_PATH: z.string().min(1).default("./logs/audit.jsonl"),
    ASK_BODY_LIMIT_BYTES: z.coerce
      .number()
      .int()
      .min(256)
      .max(1_048_576)
      .default(16_384),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(60),
    RATE_LIMIT_TIME_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(60_000),
    HR_API_KEY: z.string().optional(),
    FINANCE_API_KEY: z.string().optional(),
    GENERAL_API_KEY: z.string().optional(),
    REVOKED_API_KEY: z.string().optional(),
    RETRIEVAL_TOP_K: z.coerce.number().int().min(1).max(100).default(20),
    RERANK_TOP_K: z.coerce.number().int().min(1).max(50).default(8),
    RRF_K: z.coerce.number().int().min(1).max(500).default(60),
    RETRIEVAL_RERANK_ENABLED: z
      .enum(["true", "false", "1", "0"])
      .default("false")
      .transform((value) => value === "true" || value === "1"),
  })
  .strict();

export type Env = z.infer<typeof envSchema>;
export type ChunkMode = z.infer<typeof chunkModeSchema>;

const ENV_KEYS = [
  "NODE_ENV",
  "PORT",
  "MCP_PORT",
  "LOG_LEVEL",
  "LLM_API_KEY",
  "LLM_BASE_URL",
  "LLM_MODEL",
  "EMBEDDING_MODEL",
  "QDRANT_URL",
  "QDRANT_COLLECTION",
  "SQLITE_PATH",
  "CHUNK_MODE",
  "DATA_DIR",
  "AUDIT_LOG_PATH",
  "ASK_BODY_LIMIT_BYTES",
  "RATE_LIMIT_MAX",
  "RATE_LIMIT_TIME_WINDOW_MS",
  "HR_API_KEY",
  "FINANCE_API_KEY",
  "GENERAL_API_KEY",
  "REVOKED_API_KEY",
  "RETRIEVAL_TOP_K",
  "RERANK_TOP_K",
  "RRF_K",
  "RETRIEVAL_RERANK_ENABLED",
] as const satisfies ReadonlyArray<keyof Env>;

function runningInDocker(): boolean {
  return fs.existsSync("/.dockerenv");
}

function validateDockerRuntime(env: Env): void {
  const localOllama =
    /\/\/127\.0\.0\.1:11434|\/\/localhost:11434/i.test(env.LLM_BASE_URL);
  if (localOllama) {
    throw new ConfigError(
      "Inside Docker, LLM_BASE_URL must reach host Ollama (e.g. http://host.docker.internal:11434/v1). " +
        "Use .env.docker.example or let docker-compose.yml set LLM_BASE_URL.",
    );
  }
}

function validateRuntimePaths(env: Env): void {
  if (runningInDocker()) {
    validateDockerRuntime(env);
    return;
  }

  if (env.SQLITE_PATH.startsWith("/app/")) {
    throw new ConfigError(
      "SQLITE_PATH=/app/... is for Docker only. Local dev: SQLITE_PATH=./storage/metadata.db (see .env.example).",
    );
  }

  if (env.AUDIT_LOG_PATH.startsWith("/app/")) {
    throw new ConfigError(
      "AUDIT_LOG_PATH=/app/... is for Docker only. Local dev: AUDIT_LOG_PATH=./logs/audit.jsonl.",
    );
  }

  if (env.DATA_DIR.startsWith("/app/")) {
    throw new ConfigError(
      "DATA_DIR=/app/... is for Docker only. Local dev: DATA_DIR=./data.",
    );
  }

  if (/^https?:\/\/qdrant(?::|\/)/.test(env.QDRANT_URL)) {
    throw new ConfigError(
      "QDRANT_URL must not use host 'qdrant' outside Docker. Local dev: QDRANT_URL=http://127.0.0.1:6333.",
    );
  }

  if (/host\.docker\.internal/i.test(env.LLM_BASE_URL)) {
    throw new ConfigError(
      "LLM_BASE_URL must not use host.docker.internal outside Docker. Local dev: http://127.0.0.1:11434/v1 (see docs/OLLAMA.md).",
    );
  }
}

function pickEnv(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const picked: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    const value = source[key];
    if (value !== undefined) {
      picked[key] = value;
    }
  }
  return picked;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(pickEnv(source));
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new ConfigError(`Invalid environment configuration: ${detail}`);
  }
  validateRuntimePaths(parsed.data);
  return parsed.data;
}

export { envSchema, logLevelSchema, chunkModeSchema };