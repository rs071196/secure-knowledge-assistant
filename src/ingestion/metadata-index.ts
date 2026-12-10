import type { MetadataStore } from "../retrieval/metadata-store.js";
import type { SectionChunk } from "./types.js";

export interface IndexMetadataOptions {
  pruneOrphans?: boolean;
}

export interface IndexMetadataResult {
  chunksIndexed: number;
  orphansRemoved: number;
}

export async function indexChunksInMetadataStore(
  chunks: readonly SectionChunk[],
  metadataStore: MetadataStore,
  options: IndexMetadataOptions = {},
): Promise<IndexMetadataResult> {
  const pruneOrphans = options.pruneOrphans ?? true;

  await metadataStore.upsertChunks(chunks);

  const retained = new Set(chunks.map((chunk) => chunk.chunkId));
  const orphansRemoved = pruneOrphans
    ? await metadataStore.pruneOrphans(retained)
    : 0;

  return {
    chunksIndexed: chunks.length,
    orphansRemoved,
  };
}