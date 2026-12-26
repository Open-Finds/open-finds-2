import { CATEGORIES, distanceKm, emptyDraft, venueKey, type Category, type DraftStop, type PlannerDraft, type PlannerVenue } from './planner';
import { MAX_DAYS } from './planDays';
import { brandKey } from './venueBranches';

/**
 * A plan over several days (founder, 17 Dec: up to 28 days, six stops each, every day with its own mix).
 * The planner always works on one day: that day's stops and mix sit in `draft.stops` and `draft.counts`, as they do
 * for a one-day plan, and the rest wait in `draft.days`. Read every day with allDays(), never `draft.days` itself:
 * the open day's entry there is out of date.
 */
export type DayPlan = { stops: DraftStop[]; counts: Record<Category, number>; want: number };
export const DAY_STOPS = 6;
export const DEFAULT_WANT = 3;

const blankDay = (): DayPlan => ({ stops: [], counts: { ...emptyDraft().counts }, want: DEFAULT_WANT });
export const openDayOf = (d: PlannerDraft): number => (d.days ? d.day ?? 0 : 0);

export function allDays(d: PlannerDraft): DayPlan[] {
  const now: DayPlan = { stops: d.stops, counts: d.counts, want: d.want ?? DEFAULT_WANT };
  return d.days ? d.days.map((day, i) => (i === openDayOf(d) ? now : day)) : [now];
}

function withAll(d: PlannerDraft, days: DayPlan[], open: number): PlannerDraft {
  const day = Math.min(Math.max(0, open), days.length - 1);
  const { stops, counts, want } = days[day];
  const next: PlannerDraft = { ...d, stops, counts, want, savedAt: Date.now(), days, day };
  if (days.length === 1) { delete next.days; delete next.day; }
  return next;
}

/** More days start empty; fewer drop the last ones, with their stops (the screen asks first). */
export function setDayCount(d: PlannerDraft, count: number): PlannerDraft {
  const n = Math.min(MAX_DAYS, Math.max(1, Math.round(count)));
  const days = allDays(d).slice(0, n);
  while (days.length < n) days.push(blankDay());
  return withAll(d, days, openDayOf(d));
}
export const openDay = (d: PlannerDraft, day: number): PlannerDraft => withAll(d, allDays(d), day);

/** Puts whole days in place, such as a saved plan being edited. */
export const setDays = (d: PlannerDraft, stops: DraftStop[][]): PlannerDraft => withAll(d, stops.map((s) => ({ ...blankDay(), stops: s })), 0);

/** To the end of another day. Nothing happens when that day is full, or has it already. */
export function moveToDay(d: PlannerDraft, key: string, to: number): PlannerDraft {
  const days = allDays(d); const from = openDayOf(d);
  const stop = days[from].stops.find((s) => venueKey(s) === key);
  if (!stop || to === from || !days[to] || days[to].stops.length >= DAY_STOPS || days[to].stops.some((s) => venueKey(s) === key)) return d;
  return withAll(d, days.map((day, i) => (i === from ? { ...day, stops: day.stops.filter((s) => s !== stop) } : i === to ? { ...day, stops: [...day.stops, stop] } : day)), from);
}

/** This day's number of stops and mix, for every day. */
export function sameMixEveryDay(d: PlannerDraft): PlannerDraft {
  const days = allDays(d); const { counts, want } = days[openDayOf(d)];
  return withAll(d, days.map((day) => ({ ...day, counts: { ...counts }, want })), openDayOf(d));
}

export const mixTotal = (counts: Record<Category, number>) => Object.values(counts).reduce((sum, n) => sum + n, 0);
export const stopTotal = (days: DayPlan[]) => days.reduce((sum, day) => sum + day.stops.length, 0);

type Spot = { lat: number; lon: number };
const spotOf = (v: { lat: number | null; lon: number | null }): Spot | null => (v.lat != null && v.lon != null ? { lat: v.lat, lon: v.lon } : null);

/**
 * Randomises the given days from `pool`. Stops people chose themselves stay; only earlier random ones are replaced.
 * No place comes up twice in the plan. A day's places are near one another, and each day starts from the saves
 * closest to the day before, so a trip finishes one city before it goes on to the next.
 */
export function randomiseDays(d: PlannerDraft, which: number[], pool: PlannerVenue[], random = Math.random): PlannerDraft {
  const days = allDays(d).map((day, i) => (which.includes(i) ? { ...day, stops: day.stops.filter((s) => s.addedFrom !== 'random') } : day));
  const used = new Set(days.flatMap((day) => day.stops.map(venueKey)));
  // Never two branches of one chain in a plan (21 Dec 2026): a chain in it already, or picked now, takes its others out.
  const chains = new Set(days.flatMap((day) => day.stops.map(brandKey)).filter(Boolean));
  const left = new Map(pool.filter((v) => !used.has(venueKey(v)) && !chains.has(brandKey(v))).map((v) => [venueKey(v), v]));
  for (const i of [...which].sort((a, b) => a - b)) {
    const day = days[i]; if (!day) continue;
    const mix = mixTotal(day.counts);
    const need = new Map(CATEGORIES.map((c) => [c, Math.max(0, day.counts[c] - day.stops.filter((s) => s.category === c).length)]));
    let room = Math.min(DAY_STOPS - day.stops.length, mix ? [...need.values()].reduce((sum, n) => sum + n, 0) : day.want - day.stops.length);
    if (room <= 0) continue;
    const fits = [...left.values()].filter((v) => !mix || need.get(v.category)! > 0);
    if (!fits.length) continue;
    const centres = day.stops.map(spotOf).filter((s): s is Spot => !!s);
    const before = days.slice(0, i).reverse().flatMap((earlier) => [...earlier.stops].reverse().map(spotOf)).find(Boolean) ?? null;
    const placed = fits.filter(spotOf);
    let centre: Spot | null = centres[0] ?? null;
    // One day on its own, or the first: anywhere. After that: what's nearest to the day before.
    if (!centre && placed.length) {
      centre = which.length > 1 && before ? spotOf(placed.reduce((best, v) => (distanceKm(before, spotOf(v)!) < distanceKm(before, spotOf(best)!) ? v : best)))
        : spotOf(placed[Math.floor(random() * placed.length)]);
    }
    const far = (v: PlannerVenue) => { const s = spotOf(v); return centre && s ? distanceKm(centre, s) : Infinity; };
    const near = fits.map((v) => ({ v, km: far(v), tie: random() })).sort((a, b) => (a.km === b.km ? 0 : a.km - b.km) || a.tie - b.tie).map((x) => x.v);
    const take = (v: PlannerVenue) => {
      day.stops = [...day.stops, { ...v, time: d.startTime, addedFrom: 'random' }]; left.delete(venueKey(v)); near.splice(near.indexOf(v), 1); room--;
      // Its other branches go too. `near` is nearest first, so the branch taken was the closest one.
      const chain = brandKey(v);
      if (chain) for (const other of [...near]) if (brandKey(other) === chain) { left.delete(venueKey(other)); near.splice(near.indexOf(other), 1); }
    };
    if (mix) for (const c of CATEGORIES) for (let n = need.get(c)!; n > 0 && room > 0; n--) { const v = near.find((x) => x.category === c); if (!v) break; take(v); }
    else while (room > 0 && near.length) {
      // No mix: different kinds of place, from the closest ones.
      const have = new Set(day.stops.map((s) => s.category));
      take(near.slice(0, day.want * 3).find((v) => !have.has(v.category)) ?? near[0]);
    }
  }
  return withAll(d, days, openDayOf(d));
}

const isCounts = (c: unknown): c is Record<Category, number> => !!c && typeof c === 'object' && CATEGORIES.every((k) => Number.isInteger((c as Record<string, number>)[k]) && (c as Record<string, number>)[k] >= 0);
/** Whether the days kept on this phone can be used; a broken copy must not stop the planner opening. */
export function validDays(days: unknown, day: unknown): boolean {
  return Array.isArray(days) && days.length >= 2 && days.length <= MAX_DAYS && Number.isInteger(day) && (day as number) >= 0 && (day as number) < days.length
    && days.every((d: Partial<DayPlan> | null) => !!d && isCounts(d.counts) && Number.isInteger(d.want) && d.want! >= 1 && d.want! <= DAY_STOPS && Array.isArray(d.stops) && d.stops.length <= DAY_STOPS
      && d.stops.every((s) => typeof s?.name === 'string' && typeof s.address === 'string' && typeof s.time === 'string'));
}
