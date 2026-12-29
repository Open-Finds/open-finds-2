import { beforeEach, expect, it, vi } from 'vitest';
import { fetchPlannerDaysSupport, fetchPlannerSixStopSupport, fetchPlannerTimingSupport, fetchPremiumUnlocked, forgetSettings, supabase } from './supabase';

let rows: { key: string; value: unknown }[] = [];
const asked = vi.fn();
beforeEach(() => {
  forgetSettings(); asked.mockClear();
  rows = [{ key: 'premium_unlocked', value: true }, { key: 'planner_days', value: true }, { key: 'planner_six_stops', value: 'true' }];
  vi.spyOn(supabase, 'from').mockImplementation(((table: string) => ({ select: () => ({ in: async () => { asked(table); return { data: rows, error: null }; } }) })) as never);
});

it('reads the switches together once, and reuses them for the planner', async () => {
  expect(await fetchPlannerDaysSupport()).toBe(true);
  // Only a real yes counts, as before.
  expect(await fetchPlannerSixStopSupport()).toBe(false);
  expect(await fetchPlannerTimingSupport()).toBe(false);
  expect(asked).toHaveBeenCalledTimes(1);
});

it('never answers from a kept copy whether Premium is open to everyone', async () => {
  expect(await fetchPremiumUnlocked()).toBe(true);
  rows = [{ key: 'premium_unlocked', value: false }];
  expect(await fetchPremiumUnlocked()).toBe(false);
});

it('asks again when the app is reopened, and does not keep an empty answer', async () => {
  rows = [];
  expect(await fetchPlannerDaysSupport()).toBe(false);
  rows = [{ key: 'planner_days', value: true }];
  expect(await fetchPlannerDaysSupport()).toBe(true);
  document.dispatchEvent(new Event('visibilitychange'));
  await fetchPlannerDaysSupport();
  expect(asked).toHaveBeenCalledTimes(3);
});
