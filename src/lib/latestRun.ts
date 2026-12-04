/**
 * Only the latest of several overlapping requests may show its answer. Production's paste-link Save Venues once showed
 * another post's venues (1 Dec 2026): a slower, earlier lookup finished after the newer one and replaced its results.
 * Call start() when a lookup begins and check isLatest(run) before using its answer; cancel() makes every running lookup stale.
 */
export function latestRun() {
  let current = 0;
  return {
    start: () => ++current,
    isLatest: (run: number) => run === current,
    cancel: () => { current += 1; },
  };
}
