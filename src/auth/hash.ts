import { createHash, timingSafeEqual } from "node:crypto";

export function hashApiKey(rawKey: string): Buffer {
  return createHash("sha256").update(rawKey, "utf8").digest();
}

export function hashesEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}