import { OpenAIEmbeddings } from "@langchain/openai";

import type { Env } from "../config/env.js";
import { ConfigError } from "../shared/errors.js";

export interface EmbeddingService {
  readonly modelName: string;
  embedDocuments(texts: readonly string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
  detectVectorSize(): Promise<number>;
}

function missingKeyEmbeddingService(modelName: string): EmbeddingService {
  const fail = (): Promise<never> => {
    return Promise.reject(
      new ConfigError(
        "LLM_API_KEY is required for embedding-based retrieval and ingestion",
      ),
    );
  };

  return {
    modelName,
    embedDocuments: () => fail(),
    embedQuery: () => fail(),
    detectVectorSize: () => fail(),
  };
}

export function createEmbeddingService(
  env: Env,
  options?: { requireApiKey?: boolean },
): EmbeddingService {
  if (!env.LLM_API_KEY?.trim()) {
    if (options?.requireApiKey) {
      throw new ConfigError(
        "LLM_API_KEY is required to generate embeddings for ingestion",
      );
    }
    return missingKeyEmbeddingService(env.EMBEDDING_MODEL);
  }

  const model = new OpenAIEmbeddings({
    apiKey: env.LLM_API_KEY,
    model: env.EMBEDDING_MODEL,
    configuration: {
      baseURL: env.LLM_BASE_URL,
    },
  });

  return {
    modelName: env.EMBEDDING_MODEL,
    async embedDocuments(texts: readonly string[]): Promise<number[][]> {
      if (texts.length === 0) {
        return [];
      }
      return model.embedDocuments([...texts]);
    },
    async embedQuery(text: string): Promise<number[]> {
      return model.embedQuery(text);
    },
    async detectVectorSize(): Promise<number> {
      const probe = await model.embedQuery("dimension-probe");
      return probe.length;
    },
  };
}