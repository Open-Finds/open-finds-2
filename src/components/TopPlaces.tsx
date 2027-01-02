import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { kindAndPlace } from '../lib/discoverPlaces';
import { TOP_MAX, type TopPlace } from '../lib/profilePage';
import type { SavedVenue } from '../lib/supabase';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { categoryOf } from '../lib/taxonomy';
import { matchesVenueSearch } from '../lib/venueSearch';
import { FullPage } from './FullPage';
import { PlaceThumb, SearchBox } from './planner/Calm';
import { VenueThumb } from './VenueThumb';

const PAGE = 40;

/** Somebody's three favourite places, in their order: the photo, its number and its name (founder, 2 Jan 2027). */
export function TopPlaces({ places, mine, says, mark, onOpen }: {
  places: TopPlace[]; /** An old photo of mine can be asked for again. */ mine?: boolean;
  /** What a tap does, for a screen reader. */ says: (place: TopPlace) => string; /** In the corner. */ mark?: (place: TopPlace) => ReactNode; onOpen: (place: TopPlace) => void;
}) {
  return <ol className="grid grid-cols-3 gap-2">{places.map((p, i) => {
    const Icon = CATEGORY_ICONS[categoryOf(p)];
    return <li key={p.id} className="min-w-0"><button type="button" aria-label={`${i + 1}. ${says(p)}`} onClick={() => onOpen(p)}
      className="relative block h-36 w-full overflow-hidden rounded-lg bg-ai-soft text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <VenueThumb venueId={p.id} type={p.type} photoUrl={p.photo_url} checked canFetch={!!mine} className="absolute inset-0 size-full rounded-none bg-ai-soft" fallback={<Icon size={30} className="mb-8 text-ai" />} />
      {p.photo_url && <span aria-hidden className="home-fade home-fade-small absolute inset-0" />}
      <span aria-hidden className="absolute left-2 top-2 grid size-7 place-items-center rounded-full bg-background text-small font-bold text-foreground">{i + 1}</span>
      {mark && <span aria-hidden className="absolute right-2 top-2">{mark(p)}</span>}
      <span className={`absolute inset-x-2 bottom-2 line-clamp-2 text-label [overflow-wrap:anywhere] ${p.photo_url ? 'album-line' : 'text-foreground'}`}>{p.name}</span>
    </button></li>; })}</ol>;
}

/** Choosing my three, in the order they are tapped. */
export function PickTop({ venues, now, onSave, onBack }: { /** Every place of mine that friends may see. */ venues: SavedVenue[]; now: string[]; onSave: (ids: string[]) => Promise<void>; onBack: () => void }) {
  const [picked, setPicked] = useState(now), [query, setQuery] = useState(''), [shown, setShown] = useState(PAGE), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const found = venues.filter((v) => matchesVenueSearch(v, query)), full = picked.length >= TOP_MAX;
  const save = async () => { setBusy(true); setFailed(false); try { await onSave(picked); } catch { setFailed(true); setBusy(false); } };
  return <FullPage title="My top 3" onBack={() => { if (!busy) onBack(); }} footer={<>
    {failed && <p role="alert" className="mb-2 text-center text-small text-destructive-text">That could not be saved. Check your connection and try again.</p>}
    <button type="button" className="btn-primary btn-lg w-full" disabled={busy || picked.join() === now.join()} onClick={() => void save()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Saving…' : 'Save'}</button></>}>
    <p role="status" className="mb-3 mt-2 text-small text-muted-foreground">{full ? 'That is three. Tap one again to take it off.' : 'Tap them in order, your favourite first. Your friends see them on your page.'}</p>
    <SearchBox value={query} onChange={(text) => { setQuery(text); setShown(PAGE); }} label="Search your places" />
    {found.length ? <div role="group" aria-label="Your places" className="mt-2">{found.slice(0, shown).map((v) => { const at = picked.indexOf(v.id);
      return <button key={v.id} type="button" aria-pressed={at >= 0} disabled={busy || (full && at < 0)} onClick={() => setPicked((all) => at >= 0 ? all.filter((id) => id !== v.id) : [...all, v.id])}
        className="flex min-h-[68px] w-full items-center gap-3 border-b border-border py-2 text-left disabled:opacity-50">
        <PlaceThumb category={categoryOf(v)} raw={v} />
        <span className="min-w-0 flex-1"><span className="block truncate text-label">{v.name}</span> <span className="block truncate text-small text-muted-foreground">{kindAndPlace(v)}</span></span>
        <span className={`grid size-8 shrink-0 place-items-center rounded-full text-label ${at >= 0 ? 'bg-primary text-primary-foreground' : 'border-2 border-input'}`}>{at >= 0 && at + 1}</span>
      </button>; })}</div>
      : <p className="mt-8 text-center text-small text-muted-foreground">{query ? 'None of your places match that.' : 'Save a few places first, then pick your favourites.'}</p>}
    {found.length > shown && <button type="button" className="btn-ai-soft mt-4 w-full" onClick={() => setShown(shown + PAGE)}>Show more</button>}
  </FullPage>;
}
