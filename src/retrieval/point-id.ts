import { createHash } from "node:crypto";

/**
 * Maps a deterministic application chunk id to a Qdrant point id (UUID string).
 */
export function chunkIdToPointId(chunkId: string): string {
  const hash = createHash("sha256").update(chunkId, "utf8").digest();
  const bytes = Uint8Array.from(hash.subarray(0, 16));
  const byte6 = bytes[6] ?? 0;
  const byte8 = bytes[8] ?? 0;
  bytes[6] = (byte6 & 0x0f) | 0x50;
  bytes[8] = (byte8 & 0x3f) | 0x80;

  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}