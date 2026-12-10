export { createKnowledgeServiceFromEnv } from "./create-knowledge-service.js";
export { KnowledgeNotFoundError } from "./errors.js";
export {
  DefaultKnowledgeService,
  type KnowledgeService,
  type KnowledgeServiceDeps,
  type KnowledgeServiceOptions,
} from "./knowledge-service.js";
export type {
  DocumentSectionResult,
  KnowledgeCitation,
  ListedSource,
  SearchKnowledgeResultItem,
} from "./types.js";