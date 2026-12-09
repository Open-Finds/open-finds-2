import { describe, expect, it } from 'vitest';
import { latestRun } from './latestRun';

describe('latestRun', () => {
  it('lets only the newest lookup show its answer, so an earlier post never replaces a later one', () => {
    const runs = latestRun();
    const first = runs.start();
    const second = runs.start();
    expect(runs.isLatest(first)).toBe(false);
    expect(runs.isLatest(second)).toBe(true);
  });

  it('makes a running lookup stale when the link is changed', () => {
    const runs = latestRun();
    const run = runs.start();
    runs.cancel();
    expect(runs.isLatest(run)).toBe(false);
  });
});
