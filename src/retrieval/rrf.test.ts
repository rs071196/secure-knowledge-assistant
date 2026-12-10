import { describe, expect, it } from "vitest";

import { reciprocalRankFusion } from "./rrf.js";

describe("reciprocalRankFusion", () => {
  it("boosts items present in both rankings", () => {
    const fused = reciprocalRankFusion({
      semanticOrder: ["a", "b", "c"],
      lexicalOrder: ["b", "d"],
      k: 60,
    });

    expect(fused[0]?.chunkId).toBe("b");
    expect(fused[0]?.channels).toEqual(["lexical", "semantic"]);
    expect(fused.find((item) => item.chunkId === "a")?.channels).toEqual([
      "semantic",
    ]);
    expect(fused.find((item) => item.chunkId === "d")?.channels).toEqual([
      "lexical",
    ]);
  });

  it("uses k=60 by default", () => {
    const fused = reciprocalRankFusion({
      semanticOrder: ["only-semantic"],
    });
    expect(fused[0]?.score).toBeCloseTo(1 / 61);
  });
});