export function median(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  const low = sorted[mid - 1] ?? 0;
  const high = sorted[mid] ?? 0;
  return (low + high) / 2;
}

export async function sampleDurations(
  operation: () => Promise<void>,
  count: number,
): Promise<number[]> {
  const durations: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const started = performance.now();
    await operation();
    durations.push(performance.now() - started);
  }
  return durations;
}

export interface TimingComparison {
  restrictedMedian: number;
  missingMedian: number;
  medianDelta: number;
  paddingFloor: number;
  allowedSkew: number;
}

/** Computes timing comparison metrics (assert in tests; no exact equality required). */
export function compareTimingDistributions(
  restrictedSamples: readonly number[],
  missingSamples: readonly number[],
  minPaddingMs: number,
): TimingComparison {
  const restrictedMedian = median(restrictedSamples);
  const missingMedian = median(missingSamples);
  const medianDelta = Math.abs(restrictedMedian - missingMedian);
  const paddingFloor = Math.max(0, minPaddingMs - 8);
  const allowedSkew = Math.max(80, minPaddingMs * 3);
  return {
    restrictedMedian,
    missingMedian,
    medianDelta,
    paddingFloor,
    allowedSkew,
  };
}