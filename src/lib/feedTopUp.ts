import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { discoverPlaces, fetchFeedPlaces, fetchQuickFindPhoto, searchGooglePlaces, type GooglePlaceChoice, type PlacePhoto } from './apiKeys';
import type { Coord } from './geolocation';
import { inAttempt } from './inAttempt';
import { cardCategory, deckKey, freshFirst, kmFrom, placeKey, recentlySeen, roughOrigin, viewSearch, type QuickView } from './quickFind';
import type { SavedVenue } from './supabase';
import { isSuburb } from './plainSearch';
import type { Category } from './taxonomy';

/** A place straight from Google. `photo`: undefined until it was asked for. */
export type FeedGoogle = { place: GooglePlaceChoice; category: Category; photo?: PlacePhoto | null };
/** Each photo costs, so this is also the most photos one top-up can ask for. */
export const TOP_UP_PLACES = 10;
const OWN_PLACES = 10, OWN_WITHIN_KM = 50, SAME_AREA_KM = 5, DAY_MS = 86_400_000;
/** Well before the end, so a scroll never stops at a spinner, but not for somebody who only looks at the first places. */
const AHEAD = '1200px';

/** Today's places, while the app stays open. Google does not allow keeping them on the phone. */
type Kept = { userId?: string; coord: Coord; when: number; places: FeedGoogle[] };
let kept: Kept[] = [];
export const resetTopUpsForTests = () => { kept = []; searched.clear(); };
const keptNear = (userId: string | undefined, coord: Coord) => kept.find((k) => k.userId === userId && Date.now() - k.when < DAY_MS && (kmFrom(k.coord, coord) ?? Infinity) < SAME_AREA_KM);

/** Asked for once, also when they leave and come back. */
const photoOf = async (g: FeedGoogle): Promise<PlacePhoto | null> => {
  if (g.photo !== undefined || !g.place.venueToken) return g.photo ?? null;
  try { g.photo = await fetchQuickFindPhoto(g.place.venueToken); } catch { g.photo = null; }
  return g.photo;
};

/**
 * A search or filter with fewer places than this is filled up from Google: one page. It was five, so somebody with five matcha places of their
 * own was never shown another one (founder, 30 Dec 2026).
 */
export const ENOUGH_PLACES = 20;
/** "Darling Harbour" is a part of town, not somewhere to go: Google lists it among its attractions. */
const isArea = (g: FeedGoogle) => isSuburb(g.place.name);
const SEARCH_WITHIN_KM = 25;
const searched = new Map<string, { when: number; places: FeedGoogle[] }>();
/**
 * More places from Google for a search or filter that found few (founder, 30 Dec 2026). A food or a kind of place counts as one of the
 * person's Quick Find searches for the day (10, kept by the server); a name is looked up as anywhere else. The same search is asked once a day.
 * When there are none left, or no signal, the page goes on without.
 */
export function useSearchTopUp({ userId, coord, view, km, saved, avoid }: {
  userId?: string; coord: Coord; /** What is looked for, or null while there is enough. */ view: QuickView | null; km: number | null; saved: SavedVenue[]; avoid: string[] | null;
}) {
  const id = view && `${userId}|${deckKey(view, coord)}`, [asking, setAsking] = useState<string | null>(null), /** No signal, or no searches left today: not asked again on this visit. */ [failed, setFailed] = useState<string | null>(null);
  const known = id ? searched.get(id) : undefined, fresh = !!known && Date.now() - known.when < DAY_MS;
  useEffect(() => {
    if (!id || !view || fresh || asking === id || failed === id) return;
    setAsking(id);
    const near = roughOrigin(coord), { query } = viewSearch(view);
    const found = view.kind === 'name' ? searchGooglePlaces(query, undefined, near, 5, true) : inAttempt('quick-find', (attempt) => discoverPlaces(query, attempt, near, view.kind === 'category' && view.id === 'activity' ? { only: 'activity' } : {})).then((r) => r.places);
    found.then((rows) => { searched.set(id, { when: Date.now(), places: rows.map((place) => ({ place, category: cardCategory(view, place) })) }); }, () => setFailed(id))
      .finally(() => setAsking((now) => now === id ? null : now));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const own = useMemo(() => new Set(saved.map(placeKey)), [saved]);
  const places = (fresh ? known.places : []).filter((g) => !isArea(g) && !avoid?.includes(`category:${g.category}`) && (kmFrom(coord, g.place) ?? Infinity) <= (km ?? SEARCH_WITHIN_KM));
  return { places: places.slice(0, TOP_UP_PLACES), isOwn: (g: FeedGoogle) => own.has(placeKey(g.place)), finding: !!id && !fresh && failed !== id, photoOf };
}

/**
 * What a For you that runs short goes on with (founder, 28 Dec 2026): a few new places from Google, then their own that they have not been
 * to. Google is asked once a day, and only when the end of what is new comes near; without an answer the feed goes on.
 */
export function useFeedTopUp({ userId, coord, wanted, saved, avoid, added }: {
  userId?: string; coord: Coord; /** The end of what is new is on the page. */ wanted: boolean; saved: SavedVenue[]; /** What they never want. */ avoid: string[] | null; /** Saved just now, by placeKey: not something to be reminded of yet. */ added: Record<string, true>;
}) {
  const { lat, lon } = roughOrigin(coord), end = useRef<HTMLLIElement>(null), [answer, setAnswer] = useState<{ at: string; places: FeedGoogle[] | null } | null>(null);
  const at = `${userId}:${lat},${lon}`, now = answer?.at === at ? answer : null, before = now ? undefined : keptNear(userId, { lat, lon });
  const places = now ? now.places : before?.places ?? null, done = !!before || !!now?.places, finding = !!now && !now.places;
  // In this order for as long as they stay: it must not move under them.
  const seen = useMemo(() => recentlySeen(userId), [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const mineNow = useRef(saved); mineNow.current = saved;

  const ask = useCallback(async () => {
    setAnswer({ at, places: null });
    let found: FeedGoogle[] = [];
    try {
      const own = new Set(mineNow.current.map(placeKey));
      const rows = (await fetchFeedPlaces({ lat, lon }, Math.floor(Date.now() / DAY_MS))).filter((p) => !own.has(placeKey(p)));
      found = freshFirst(rows, recentlySeen(userId)).slice(0, TOP_UP_PLACES).map(({ category, ...place }) => ({ place, category }));
      kept = [{ userId, coord: { lat, lon }, when: Date.now(), places: found }, ...kept].slice(0, 5);
    } catch { /* no signal: the feed goes on without, and the next visit tries again */ }
    setAnswer((a) => a?.at === at ? { at, places: found } : a);
  }, [at, lat, lon, userId]);
  const idle = wanted && !done && !finding;
  useEffect(() => {
    if (!idle || !end.current || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver((s) => { if (s.some((x) => x.isIntersecting)) { watch.disconnect(); void ask(); } }, { rootMargin: AHEAD });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [idle, ask]);

  const google = useMemo(() => (places ?? []).filter((g) => !isArea(g) && !avoid?.includes(`category:${g.category}`)), [places, avoid]);
  const mine = useMemo(() => freshFirst(saved.filter((v) => v.user_id === userId && !v.visited && !added[placeKey(v)] && (kmFrom({ lat, lon }, v) ?? Infinity) <= OWN_WITHIN_KM)
    .sort((a, b) => kmFrom({ lat, lon }, a)! - kmFrom({ lat, lon }, b)!), seen).slice(0, OWN_PLACES), [saved, userId, added, lat, lon, seen]);
  return { end, google, mine, finding, done: done || typeof IntersectionObserver === 'undefined', photoOf };
}
