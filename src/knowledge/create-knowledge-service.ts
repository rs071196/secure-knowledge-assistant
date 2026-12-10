import type { Env } from "../config/env.js";
import { createKnowledgeRetrieverFromEnv } from "../retrieval/create-retrieval.js";
import { createSqliteMetadataStoreFromEnv } from "../retrieval/sqlite-metadata-store.js";
import {
  DefaultKnowledgeService,
  type KnowledgeService,
} from "./knowledge-service.js";

export function createKnowledgeServiceFromEnv(env: Env): KnowledgeService {
  return new DefaultKnowledgeService({
    retriever: createKnowledgeRetrieverFromEnv(env),
    metadataStore: createSqliteMetadataStoreFromEnv(env),
  });
}