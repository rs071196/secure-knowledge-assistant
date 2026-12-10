import { describe, expect, it } from "vitest";

import { chunkIdToPointId } from "./point-id.js";

describe("chunkIdToPointId", () => {
  it("is deterministic for the same chunk id", () => {
    const chunkId = "finance-policy::1.0::overview";
    expect(chunkIdToPointId(chunkId)).toBe(chunkIdToPointId(chunkId));
  });

  it("returns a UUID-shaped identifier", () => {
    const pointId = chunkIdToPointId("hr-handbook::3.1::code-of-conduct");
    expect(pointId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});