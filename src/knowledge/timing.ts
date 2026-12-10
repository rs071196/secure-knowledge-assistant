export async function padElapsed(startedAtMs: number, minimumMs: number): Promise<void> {
  if (minimumMs <= 0) {
    return;
  }
  const remaining = minimumMs - (Date.now() - startedAtMs);
  if (remaining > 0) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, remaining);
    });
  }
}