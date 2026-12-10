import { QdrantClient } from "@qdrant/js-client-rest";

import type { Env } from "../config/env.js";
import { buildTeamAclFilter } from "./filters.js";
import { chunkIdToPointId } from "./point-id.js";
import type {
  ChunkVectorPayload,
  EnsureCollectionOptions,
  VectorSearchHit,
  VectorSearchOptions,
  VectorStoreHealth,
  VectorUpsertRecord,
} from "./types.js";
import type { VectorStore } from "./vector-store.js";

const VECTOR_DISTANCE = "Cosine";

function isChunkPayload(value: unknown): value is ChunkVectorPayload {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.chunk_id === "string" &&
    typeof record.doc_id === "string" &&
    typeof record.team === "string"
  );
}

export interface QdrantStoreOptions {
  url: string;
  collectionName: string;
}

export function createQdrantStoreFromEnv(env: Env): QdrantVectorStore {
  return new QdrantVectorStore({
    url: env.QDRANT_URL,
    collectionName: env.QDRANT_COLLECTION,
  });
}

export class QdrantVectorStore implements VectorStore {
  readonly collectionName: string;

  private readonly client: QdrantClient;

  constructor(options: QdrantStoreOptions) {
    this.collectionName = options.collectionName;
    this.client = new QdrantClient({ url: options.url });
  }

  async healthCheck(): Promise<VectorStoreHealth> {
    try {
      const collections = await this.client.getCollections();
      const collection = collections.collections.find(
        (entry) => entry.name === this.collectionName,
      );

      if (!collection) {
        return {
          ok: true,
          collection: this.collectionName,
          detail: "collection_not_initialized",
        };
      }

      const info = await this.client.getCollection(this.collectionName);
      const vectorSize = extractVectorSize(info.config.params.vectors);
      const pointsCount = info.points_count ?? undefined;

      return {
        ok: true,
        collection: this.collectionName,
        ...(vectorSize !== undefined ? { vectorSize } : {}),
        ...(pointsCount !== undefined ? { pointsCount } : {}),
      };
    } catch (error) {
      return {
        ok: false,
        collection: this.collectionName,
        detail: error instanceof Error ? error.message : "qdrant_unreachable",
      };
    }
  }

  async ensureCollection(options: EnsureCollectionOptions): Promise<void> {
    const existing = await this.client.collectionExists(this.collectionName);

    if (!existing.exists) {
      await this.client.createCollection(this.collectionName, {
        vectors: {
          size: options.vectorSize,
          distance: VECTOR_DISTANCE,
        },
      });
      await this.ensureTeamPayloadIndex();
      return;
    }

    const info = await this.client.getCollection(this.collectionName);
    const currentSize = extractVectorSize(info.config.params.vectors);

    if (currentSize === undefined) {
      throw new Error(
        `Collection ${this.collectionName} has no vector configuration`,
      );
    }

    if (currentSize !== options.vectorSize) {
      if (!options.recreateOnDimensionMismatch) {
        throw new Error(
          `Collection ${this.collectionName} vector size ${String(currentSize)} does not match embedding size ${String(options.vectorSize)}`,
        );
      }
      await this.client.deleteCollection(this.collectionName);
      await this.client.createCollection(this.collectionName, {
        vectors: {
          size: options.vectorSize,
          distance: VECTOR_DISTANCE,
        },
      });
    }

    await this.ensureTeamPayloadIndex();
  }

  async upsert(records: VectorUpsertRecord[]): Promise<void> {
    if (records.length === 0) {
      return;
    }

    const points = records.map((record) => ({
      id: chunkIdToPointId(record.chunkId),
      vector: [...record.vector],
      payload: record.payload as unknown as Record<string, unknown>,
    }));

    await this.client.upsert(this.collectionName, {
      wait: true,
      points,
    });
  }

  async search(
    queryVector: readonly number[],
    options: VectorSearchOptions,
  ): Promise<VectorSearchHit[]> {
    const filter = buildTeamAclFilter(options.allowedDocTeams, {
      latestOnly: options.latestOnly ?? true,
    });

    const response = await this.client.query(this.collectionName, {
      query: [...queryVector],
      limit: options.limit,
      with_payload: true,
      filter,
    });

    const hits: VectorSearchHit[] = [];
    for (const point of response.points) {
      if (!isChunkPayload(point.payload)) {
        continue;
      }
      hits.push({
        chunkId: point.payload.chunk_id,
        score: point.score,
        payload: point.payload,
      });
    }
    return hits;
  }

  /** Deletes the backing collection (intended for integration tests and reindex tooling). */
  async dropCollection(): Promise<void> {
    const exists = await this.client.collectionExists(this.collectionName);
    if (exists.exists) {
      await this.client.deleteCollection(this.collectionName);
    }
  }

  async pruneOrphans(retainedChunkIds: ReadonlySet<string>): Promise<number> {
    const orphanIds: string[] = [];
    let offset: string | number | Record<string, unknown> | undefined;

    for (;;) {
      const page = await this.client.scroll(this.collectionName, {
        limit: 256,
        with_payload: ["chunk_id"],
        ...(offset !== undefined ? { offset } : {}),
      });

      for (const point of page.points) {
        const payload = point.payload as Record<string, unknown> | null;
        const chunkId = payload?.chunk_id;
        if (typeof chunkId !== "string") {
          continue;
        }
        if (!retainedChunkIds.has(chunkId)) {
          orphanIds.push(chunkIdToPointId(chunkId));
        }
      }

      const nextOffset = page.next_page_offset;
      if (nextOffset === null || nextOffset === undefined) {
        break;
      }
      offset = nextOffset;
    }

    if (orphanIds.length === 0) {
      return 0;
    }

    await this.client.delete(this.collectionName, {
      wait: true,
      points: orphanIds,
    });
    return orphanIds.length;
  }

  private async ensureTeamPayloadIndex(): Promise<void> {
    try {
      await this.client.createPayloadIndex(this.collectionName, {
        field_name: "team",
        field_schema: "keyword",
      });
    } catch {
      // Index may already exist.
    }

    try {
      await this.client.createPayloadIndex(this.collectionName, {
        field_name: "is_latest",
        field_schema: "bool",
      });
    } catch {
      // Index may already exist.
    }
  }
}

function extractVectorSize(
  vectors: unknown,
): number | undefined {
  if (typeof vectors !== "object" || vectors === null) {
    return undefined;
  }
  const record = vectors as { size?: number };
  return typeof record.size === "number" ? record.size : undefined;
}