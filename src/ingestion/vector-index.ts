import type { EmbeddingService } from "../retrieval/embeddings.js";
import { sectionChunkToPayload } from "../retrieval/payload.js";
import type { VectorStore } from "../retrieval/vector-store.js";
import type { SectionChunk } from "./types.js";

export interface IndexChunksOptions {
  embedBatchSize?: number;
  /** When true (default), delete Qdrant points not present in this ingest run. */
  pruneOrphans?: boolean;
  recreateOnDimensionMismatch?: boolean;
}

export interface IndexChunksResult {
  chunksIndexed: number;
  orphansRemoved: number;
  vectorSize: number;
}

const DEFAULT_EMBED_BATCH_SIZE = 16;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

/**
 * Embeds authorized corpus chunks and upserts them into the configured vector store.
 */
export async function indexChunksInVectorStore(
  chunks: readonly SectionChunk[],
  embeddings: EmbeddingService,
  vectorStore: VectorStore,
  options: IndexChunksOptions = {},
): Promise<IndexChunksResult> {
  const embedBatchSize = options.embedBatchSize ?? DEFAULT_EMBED_BATCH_SIZE;
  const pruneOrphans = options.pruneOrphans ?? true;

  const vectorSize = await embeddings.detectVectorSize();
  await vectorStore.ensureCollection({
    vectorSize,
    recreateOnDimensionMismatch: options.recreateOnDimensionMismatch ?? false,
  });

  const batches = chunkArray(chunks, embedBatchSize);
  let batchIndex = 0;
  for (const batch of batches) {
    batchIndex += 1;
    console.error(
      `[ingest] embedding batch ${String(batchIndex)}/${String(batches.length)} ` +
        `(${String(batch.length)} chunks, model=${embeddings.modelName})…`,
    );
    const vectors = await embeddings.embedDocuments(
      batch.map((chunk) => chunk.content),
    );
    if (vectors.length !== batch.length) {
      throw new Error("Embedding batch size mismatch");
    }

    await vectorStore.upsert(
      batch.map((chunk, index) => ({
        chunkId: chunk.chunkId,
        vector: vectors[index] ?? [],
        payload: sectionChunkToPayload(chunk),
      })),
    );
  }

  const retained = new Set(chunks.map((chunk) => chunk.chunkId));
  const orphansRemoved = pruneOrphans
    ? await vectorStore.pruneOrphans(retained)
    : 0;

  return {
    chunksIndexed: chunks.length,
    orphansRemoved,
    vectorSize,
  };
}