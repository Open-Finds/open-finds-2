import { useEffect, useMemo, useState } from 'react';
import { asVenue } from './alsoLike';
import { hasCached, useCachedState } from './cache';
import type { Coord } from './geolocation';
import { placeKey, readPlace, roughOrigin } from './quickFind';
import { fetchSavedVenues, fetchSuggestedVenues, type SavedVenue } from './supabase';
import { CATEGORIES } from './taxonomy';

const SYDNEY: Coord = { lat: -33.8688, lon: 151.2093 };
const SHOWN = 6;

/**
 * Places other people saved, for Discover: something to see before any friend is on the app. Near where Quick Find last
 * looked, else near my own saves, else Sydney. One of each kind in turn. From our own database, so it is free.
 */
export function useSomewhereNew(userId: string | undefined): { places: SavedVenue[]; city: boolean } {
  const [mine, setMine] = useCachedState<SavedVenue[]>('venues', []), [known, setKnown] = useState(() => hasCached('venues'));
  const [found, setFound] = useCachedState<SavedVenue[]>('discover:new', []);
  useEffect(() => {
    let live = true;
    fetchSavedVenues().then((all) => { if (live) setMine(all); }, () => {}).finally(() => { if (live) setKnown(true); });
    return () => { live = false; };
  }, [setMine, userId]);
  const looked = readPlace(userId)?.coord, own = mine.find((v) => v.lat != null && v.lon != null);
  const at = looked ?? (own ? { lat: own.lat!, lon: own.lon! } : null), key = JSON.stringify(roughOrigin(at ?? SYDNEY));
  useEffect(() => {
    if (!known) return;
    let live = true;
    void Promise.all(CATEGORIES.map((kind) => fetchSuggestedVenues(JSON.parse(key) as Coord, kind).catch(() => []))).then((kinds) => {
      if (!live) return;
      const longest = Math.max(0, ...kinds.map((k) => k.length));
      const turns = Array.from({ length: longest }, (_, i) => kinds.flatMap((k) => k[i] ?? [])).flat();
      const once = [...new Map(turns.filter((v) => v.photo_url).map((v) => [placeKey(v), asVenue(v)])).values()];
      // Nothing back can also mean no signal: the last ones stay.
      if (once.length) setFound(once.slice(0, 40));
    });
    return () => { live = false; };
  }, [known, key, setFound]);
  const places = useMemo(() => { const have = new Set(mine.map(placeKey)); return found.filter((v) => !have.has(placeKey(v))).slice(0, SHOWN); }, [found, mine]);
  return { places, city: !at };
}
