import type {
  EnsureCollectionOptions,
  VectorSearchHit,
  VectorSearchOptions,
  VectorStoreHealth,
  VectorUpsertRecord,
} from "./types.js";

export interface VectorStore {
  readonly collectionName: string;

  healthCheck(): Promise<VectorStoreHealth>;

  ensureCollection(options: EnsureCollectionOptions): Promise<void>;

  upsert(records: VectorUpsertRecord[]): Promise<void>;

  /**
   * Vector similarity search with mandatory ACL filter applied in the datastore.
   */
  search(
    queryVector: readonly number[],
    options: VectorSearchOptions,
  ): Promise<VectorSearchHit[]>;

  /**
   * Removes points whose `chunk_id` payload is not in `retainedChunkIds`.
   * Used after a full reindex to drop orphaned sections.
   */
  pruneOrphans(retainedChunkIds: ReadonlySet<string>): Promise<number>;
}