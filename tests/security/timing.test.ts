import { describe, expect, it } from "vitest";

import { compareTimingDistributions, median } from "./timing.js";

describe("security timing helpers", () => {
  it("computes medians for odd and even sample sizes", () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(median([30, 10, 20, 40])).toBe(25);
  });

  it("allows similar padded distributions without exact equality", () => {
    const restricted = [28, 30, 27, 29, 31, 28];
    const missing = [27, 29, 30, 28, 31, 27];
    const timing = compareTimingDistributions(restricted, missing, 25);
    expect(timing.restrictedMedian).toBeGreaterThanOrEqual(timing.paddingFloor);
    expect(timing.missingMedian).toBeGreaterThanOrEqual(timing.paddingFloor);
    expect(timing.medianDelta).toBeLessThan(timing.allowedSkew);
  });
});