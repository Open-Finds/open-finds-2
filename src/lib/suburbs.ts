/**
 * Where a suburb is, worked out from the person's own saves (founder, 6 Dec). No provider call:
 * staging's guard allows only ten place lookups in all and refuses any it has seen before.
 */
const SUBURB = /(?:^|,)\s*([^,]+?)\s+(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\s+\d{4}/i;

type Located = { address: string; lat: number | null; lon: number | null };

/** "12 Restwell St, Bankstown NSW 2200" → "Bankstown". */
export function suburbOf(address: string): string | null {
  const m = SUBURB.exec(address);
  return m ? m[1].trim() : null;
}

/** Every suburb the saves are in, A to Z, for suggestions. */
export function suburbsOf(venues: Located[]): string[] {
  const seen = new Map<string, string>();
  for (const v of venues) { const s = suburbOf(v.address); if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s); }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** The middle of the saves in that suburb (or, failing that, whose address mentions it); null if none. */
export function locateFromSaves(text: string, venues: Located[]): { lat: number; lon: number } | null {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return null;
  const placed = venues.filter((v): v is Located & { lat: number; lon: number } => v.lat != null && v.lon != null && Number.isFinite(v.lat) && Number.isFinite(v.lon));
  let hits = placed.filter((v) => suburbOf(v.address)?.toLowerCase() === wanted);
  if (!hits.length) hits = placed.filter((v) => v.address.toLowerCase().includes(wanted));
  if (!hits.length) return null;
  return { lat: hits.reduce((s, v) => s + v.lat, 0) / hits.length, lon: hits.reduce((s, v) => s + v.lon, 0) / hits.length };
}
