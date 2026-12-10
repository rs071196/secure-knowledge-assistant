import type { DocTeam } from "../shared/types.js";

/** Payload mirrored in Qdrant for ACL and citation metadata. */
export interface ChunkVectorPayload {
  chunk_id: string;
  doc_id: string;
  title: string;
  team: DocTeam;
  version: string;
  date: string;
  is_latest: boolean;
  section_id: string;
  section_heading: string;
  chapter_heading: string | null;
  source_path: string;
  source_line_start: number;
  level: 2 | 3;
}

export interface VectorUpsertRecord {
  chunkId: string;
  vector: number[];
  payload: ChunkVectorPayload;
}

export interface VectorSearchOptions {
  /** ACL teams enforced server-side in the vector query filter. */
  allowedDocTeams: readonly DocTeam[];
  limit: number;
  /** When true (default), only `is_latest` chunks are returned. */
  latestOnly?: boolean;
}

export interface VectorSearchHit {
  chunkId: string;
  score: number;
  payload: ChunkVectorPayload;
}

export interface VectorStoreHealth {
  ok: boolean;
  collection: string;
  vectorSize?: number;
  pointsCount?: number;
  detail?: string;
}

export interface EnsureCollectionOptions {
  vectorSize: number;
  /** Recreate collection when vector dimension differs. */
  recreateOnDimensionMismatch?: boolean;
}