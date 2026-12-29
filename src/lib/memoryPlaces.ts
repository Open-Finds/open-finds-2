import { insertSavedVenue, updateSavedVenue, type MemoryPlace } from './supabase';

/** The places I put in a memory become visited ones of mine. True when every one worked. */
export async function keepPlaces(places: MemoryPlace[]): Promise<boolean> {
  let all = true;
  for (const p of places) {
    try {
      if (!p.mine) await insertSavedVenue({ name: p.name, address: p.address, type: p.type, link: null, lat: p.lat, lon: p.lon, tags: p.tags ?? [], photo_url: p.photo_url ?? null, visited: true });
      else if (!p.mine.visited) await updateSavedVenue(p.mine.id, { visited: true });
    } catch { all = false; }
  }
  return all;
}

/** What to say when something failed: the database's own words when they are meant for people. */
export const memoryProblem = (e: unknown, otherwise: string) => {
  const message = (e as { message?: string } | null)?.message ?? '';
  return /^(A memory holds|An album holds|You have (added|posted)|You can (only|add)|That memory|The photos could not|That (photo|video|place) |Videos can be|Choose a photo)/.test(message) ? message : otherwise;
};
