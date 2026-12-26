import { useState } from 'react';
import { Bookmark, Check, Zap } from 'lucide-react';
import { distanceLabel, freshFirst, kmFrom, placeKey, readPlace, recentlySeen } from '../lib/quickFind';
import { suburbOf } from '../lib/shortPlace';
import { useSomewhereNew } from '../lib/somewhereNew';
import type { SavedVenue } from '../lib/supabase';
import { CATEGORY_LABELS, categoryOf } from '../lib/taxonomy';
import { useKeepPlace } from '../lib/useKeepPlace';
import { Cover, PhotoTile } from './HomeTiles';
import { SwipeTile } from './SwipeTile';

const SWIPES = 5;

/**
 * Quick Find on Discover, large (founder, 26 Dec 2026): five new places to swipe, and one button that opens the rest. It took
 * the place of Somewhere new and of Quick Find's own tab. The places come from our own database, so looking is free.
 */
export function FindTile({ userId, say, onFind }: { userId: string | undefined; say: (text: string, undo?: () => void) => void; /** On this place, or on its usual start. */ onFind: (place?: SavedVenue) => void }) {
  const { places } = useSomewhereNew(userId), [seen] = useState(() => recentlySeen(userId));
  const [kept, setKept] = useState<SavedVenue[]>([]), at = readPlace(userId);
  // One saved here leaves the list it came from. It stays on show, with a tick, so nothing jumps under the finger.
  const [shown, setShown] = useState<SavedVenue[]>([]);
  const fresh = freshFirst(places, seen).slice(0, SWIPES);
  if (fresh.length && !kept.length && fresh.map(placeKey).join() !== shown.map(placeKey).join()) setShown(fresh);
  const keep = useKeepPlace({ userId, say, onKept: (place) => setKept((all) => [...all, place]), onUndone: (place) => setKept((all) => all.filter((p) => placeKey(p) !== placeKey(place))) });
  const find = <button type="button" className="btn-primary h-12 w-full" onClick={() => onFind()}><Zap size={18} aria-hidden />Find a place</button>;
  if (!shown.length) return <section aria-label="Quick Find" className="mt-3 rounded-lg bg-ai-soft p-4 text-foreground"><h2 className="text-heading">Quick Find</h2><p className="mb-4 mt-1 text-small text-muted-foreground">Swipe through places near you, and keep the ones you like.</p>{find}</section>;
  return <section aria-label="Quick Find" className="relative mt-3">
    <SwipeTile className="h-[340px]" label="Places to try" next="Next place">{shown.map((place) => () => {
      // How far only when it is from the phone itself, not from a suburb they typed.
      const away = at?.source === 'device' && at.coord ? distanceLabel(kmFrom(at.coord, place)) : null, line = [CATEGORY_LABELS[categoryOf(place)], suburbOf(place.address), away].filter(Boolean).join(' · ');
      return <PhotoTile key={placeKey(place)} big large stacked lifted className="size-full" title="Quick Find" name={place.name} label={`Open ${place.name}, ${line}`} lines={[line]} icon={null} onClick={() => onFind(place)}
        action={kept.includes(place) ? <span role="img" aria-label={`${place.name} is in your places`} className="photo-round photo-chip absolute right-1.5 top-1.5"><Check size={19} aria-hidden /></span>
          : <button type="button" aria-label={`Save ${place.name}`} onClick={() => void keep(place)} className="photo-round photo-chip absolute right-1.5 top-1.5 after:absolute after:-inset-1 after:content-['']"><Bookmark size={19} aria-hidden /></button>}><Cover url={place.photo_url} /></PhotoTile>;
    })}</SwipeTile>
    <div className="absolute inset-x-3.5 bottom-6">{find}</div>
  </section>;
}
