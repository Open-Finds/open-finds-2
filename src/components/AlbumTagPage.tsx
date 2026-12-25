import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { ALBUM_PLACES_MAX, type MemoryPlace, type MemoryStop } from '../lib/supabase';
import type { Shot } from '../lib/albums';
import type { NameShop } from '../lib/nameShops';
import { samePlace } from '../lib/friendActivity';
import { useUndoNote } from '../lib/undoNote';
import { FullPage } from './FullPage';
import { Media } from './Media';
import { PlaceSearch } from './PlaceSearch';

/** The photos without a shop, one after the other. One tap and the next one is there: saving never holds it up (founder, 25 Dec 2026). */
export function AlbumTagPage({ ids, shots, stops, fresh, link, notice, onName, onRank, onBack }: {
  /** The photos to go through, as they were when this opened. */
  ids: string[]; shots: Shot[]; stops: MemoryStop[]; /** Chosen just now, not in the album's list yet. */ fresh: MemoryPlace[]; link: (photo: string) => string | null | undefined;
  notice: { bad: boolean; text: string } | null; onName: NameShop; /** Whoever can rank: on to that. */ onRank?: () => void; onBack: () => void;
}) {
  const [queue, setQueue] = useState(ids);
  const [at, setAt] = useState(0);
  const { node, say, clear } = useUndoNote();
  const shot = shots.find((s) => s.id === queue[at]), left = queue.length - at, url = shot && link(shot.photo);
  const missed = shots.filter((s) => queue.includes(s.id) && !s.place_id);
  const shops: (MemoryStop | MemoryPlace)[] = [...stops, ...fresh.filter((f) => !stops.some((s) => samePlace(s, f)))];
  const choose = (to: MemoryStop | MemoryPlace) => {
    const was = shot!, spot = at;
    void onName(was, to); setAt(at + 1);
    say(to.name, () => { void onName(was, null); setAt(spot); });
  };
  const alert = notice && <p role={notice.bad ? 'alert' : 'status'} className={`mt-3 text-small ${notice.bad ? 'text-destructive-text' : 'text-muted-foreground'}`}>{notice.text}</p>;
  return <FullPage title="Which shop?" onBack={onBack} note={node} action={shot && <span className="text-small text-muted-foreground" aria-live="polite">{left} left</span>}>
    {shot ? <>
      <span className="relative mt-3 block h-[36dvh] w-full overflow-hidden rounded-lg bg-muted" role="img" aria-label={`Photo ${at + 1} of ${queue.length}`}>{url && <Media key={shot.id} name={shot.photo} url={url} className="size-full object-cover" />}</span>
      {alert}
      {shops.length > 0 && <><h2 className="mb-2 mt-4 text-label">In this album</h2>
        <div role="group" aria-label="In this album" className="flex flex-wrap gap-2">{shops.map((s) => <button key={`${s.name}|${s.address}`} type="button" onClick={() => choose(s)}
          className="inline-flex min-h-12 max-w-full items-center gap-2 rounded-md border border-border bg-card px-4 text-left font-semibold"><MapPin size={16} className="shrink-0 text-primary-text" aria-hidden /><span className="min-w-0">{s.name}</span></button>)}</div></>}
      {shops.length < ALBUM_PLACES_MAX && <><h2 className="mb-2 mt-4 text-label">{shops.length ? 'Somewhere else' : 'Find the shop'}</h2><PlaceSearch chosen={shops} onAdd={choose} /></>}
      <button type="button" className="btn-ghost mt-3 min-h-11 w-full" onClick={() => { clear(); setAt(at + 1); }}>Skip this photo</button>
    </> : <div className="py-10 text-center">
      <h2 className="look-heading text-title">{missed.length ? `${missed.length} ${missed.length === 1 ? 'photo' : 'photos'} left` : 'Every photo has its shop'}</h2>{alert}
      {missed.length > 0 && <button type="button" className="btn-secondary mt-5 min-h-12 w-full" onClick={() => { clear(); setQueue(missed.map((s) => s.id)); setAt(0); }}>Go through {missed.length === 1 ? 'it' : 'them'} again</button>}
      {onRank && <button type="button" className="btn-primary mt-3 min-h-12 w-full" onClick={onRank}>Rank the shops</button>}
      <button type="button" className={`${onRank ? 'btn-ghost' : 'btn-primary'} mt-3 min-h-12 w-full`} onClick={onBack}>Done</button></div>}
  </FullPage>;
}
