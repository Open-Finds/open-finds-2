import { expect, it } from 'vitest';
import { sortStopsForNight, type Stop } from './supabase';

const s = (id: string, time: string, sort_order: number) => ({ id, time, sort_order }) as unknown as Stop;

it('a stop moved to 6 pm goes before the 7 pm and 8:30 pm stops (founder, 7 Dec)', () => {
  expect(sortStopsForNight([s('pho', '19:00:00', 0), s('pork', '20:30:00', 1), s('abra', '18:00:00', 2)]).map((x) => x.id)).toEqual(['abra', 'pho', 'pork']);
});

it('keeps after-midnight stops at the end of the night', () => {
  expect(sortStopsForNight([s('late', '00:30:00', 0), s('bar', '23:00:00', 1), s('dinner', '19:00:00', 2)]).map((x) => x.id)).toEqual(['dinner', 'bar', 'late']);
});
