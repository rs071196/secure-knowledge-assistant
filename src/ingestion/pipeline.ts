import path from "node:path";

import { chunkDocument } from "./chunk.js";
import { listCorpusMarkdownFiles, readCorpusFile } from "./load.js";
import { parseMarkdownDocument } from "./parse.js";
import type { IngestCorpusOptions, IngestionResult } from "./types.js";
import { resolveDocumentVersions } from "./versions.js";

/**
 * Loads Markdown from disk, validates metadata, resolves versions, and emits section chunks.
 * Does not write to Qdrant or SQLite.
 */
export async function ingestCorpus(
  options: IngestCorpusOptions,
): Promise<IngestionResult> {
  const { corpusDir, chunkMode } = options;
  const absoluteCorpusDir = path.resolve(corpusDir);
  const filePaths = await listCorpusMarkdownFiles(absoluteCorpusDir);

  const invalidDocuments: IngestionResult["invalidDocuments"] = [];
  const validDocuments: IngestionResult["latestDocuments"] = [];

  for (const filePath of filePaths) {
    const source = await readCorpusFile(filePath);
    const parsed = parseMarkdownDocument(source, filePath);
    if (!parsed.ok) {
      invalidDocuments.push(parsed.report);
      continue;
    }
    validDocuments.push(parsed.document);
  }

  const { latestByDocId, supersededDocuments } =
    resolveDocumentVersions(validDocuments);

  const latestDocuments = [...latestByDocId.values()].sort((a, b) =>
    a.metadata.docId.localeCompare(b.metadata.docId),
  );

  const chunks = latestDocuments.flatMap((document) =>
    chunkDocument(document, chunkMode, true),
  );

  return {
    chunks,
    latestDocuments,
    invalidDocuments,
    supersededDocuments,
    scannedFileCount: filePaths.length,
  };
}