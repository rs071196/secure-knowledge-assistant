import type { Env } from "../config/env.js";
import { createQdrantStoreFromEnv } from "../retrieval/qdrant-store.js";
import { createSqliteMetadataStoreFromEnv } from "../retrieval/sqlite-metadata-store.js";

export interface ReadinessResult {
  ready: boolean;
  checks: Record<string, boolean>;
}

export interface ReadinessProbe {
  check(): Promise<ReadinessResult>;
}

export class DefaultReadinessProbe implements ReadinessProbe {
  private readonly env: Env;

  constructor(env: Env) {
    this.env = env;
  }

  async check(): Promise<ReadinessResult> {
    const checks: Record<string, boolean> = {
      metadata_store: false,
      vector_store: false,
    };

    try {
      const metadataStore = createSqliteMetadataStoreFromEnv(this.env);
      await metadataStore.listLatestDocumentSources();
      checks.metadata_store = true;
    } catch {
      checks.metadata_store = false;
    }

    try {
      const vectorStore = createQdrantStoreFromEnv(this.env);
      const health = await vectorStore.healthCheck();
      checks.vector_store = health.ok;
    } catch {
      checks.vector_store = false;
    }

    const ready = Object.values(checks).every(Boolean);
    return { ready, checks };
  }
}

export class StaticReadinessProbe implements ReadinessProbe {
  constructor(private readonly result: ReadinessResult) {}

  check(): Promise<ReadinessResult> {
    return Promise.resolve(this.result);
  }
}