import { NO_PLACE, ownPlace, venueKey, type DraftStop, type PlannerVenue } from './planner';

/** Places from Search on Maps used in plans made on this phone, newest first, so a regular spot needs no new search. */
const KEY = (owner: string) => `unsaved:maps-places:${owner}`;
type Kept = Pick<PlannerVenue, 'name' | 'address' | 'lat' | 'lon'>;

export function earlierPlaces(owner: string): PlannerVenue[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(KEY(owner)) ?? '[]');
    return Array.isArray(rows) ? rows.filter((r: Partial<Kept> | null): r is Kept => typeof r?.name === 'string' && typeof r.address === 'string')
      .flatMap((r) => { const v = ownPlace(r); return v ? [{ ...v, lat: typeof r.lat === 'number' ? r.lat : null, lon: typeof r.lon === 'number' ? r.lon : null }] : []; }) : [];
  } catch { return []; }
}
export function keepEarlierPlaces(owner: string, stops: DraftStop[]): void {
  const used = stops.filter((s) => s.addedFrom === 'own' && s.name !== NO_PLACE);
  if (!used.length) return;
  const all = [...used, ...earlierPlaces(owner)];
  const next = all.filter((v, i) => all.findIndex((x) => venueKey(x) === venueKey(v)) === i).slice(0, 5).map(({ name, address, lat, lon }): Kept => ({ name, address, lat, lon }));
  try { localStorage.setItem(KEY(owner), JSON.stringify(next)); } catch { /* optional */ }
}
