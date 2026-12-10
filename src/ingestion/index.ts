export { ingestCorpus } from "./pipeline.js";
export {
  indexChunksInVectorStore,
  type IndexChunksOptions,
  type IndexChunksResult,
} from "./vector-index.js";
export {
  indexChunksInMetadataStore,
  type IndexMetadataOptions,
  type IndexMetadataResult,
} from "./metadata-index.js";
export { isExcludedCorpusPath } from "./exclusions.js";
export {
  parseMarkdownDocument,
  splitFrontmatter,
  validateDocumentMetadata,
} from "./parse.js";
export { splitIntoSections } from "./sections.js";
export { chunkDocument } from "./chunk.js";
export {
  compareVersions,
  compareDocumentsForRecency,
  resolveDocumentVersions,
  isLatestDocument,
} from "./versions.js";
export { listCorpusMarkdownFiles, readCorpusFile } from "./load.js";
export type {
  DocumentMetadata,
  ParsedMarkdownDocument,
  MarkdownSection,
  SectionChunk,
  InvalidDocumentReport,
  SupersededDocumentReport,
  IngestionResult,
  IngestCorpusOptions,
} from "./types.js";