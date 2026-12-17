import { useState } from 'react';
import { ArrowRight, Bookmark, Check, Loader2, Lock, MapPin, Users } from 'lucide-react';
import type { FriendActivity, MemoryStop } from '../lib/supabase';
import { memoryContents, memoryCover, memoryPlacePhoto } from '../lib/friendActivity';
import { usePostPhotos } from '../lib/usePostPhotos';
import { Media } from './Media';
import { PersonInitial } from './PersonInitial';

/** First letters, overlapping. */
export function People({ people }: { people: { id: string; name: string }[] }) {
  return <span className="flex shrink-0 -space-x-3" aria-hidden>{people.slice(0, 4).map((p) => <span key={p.id} className="rounded-full border-2 border-card"><PersonInitial name={p.name} /></span>)}
    {people.length > 4 && <span className="grid size-11 place-items-center rounded-full border-2 border-card bg-muted text-small font-bold">+{people.length - 4}</span>}</span>;
}

/** An album on My memories. */
export function MemoryTile({ item, onOpen }: { item: FriendActivity; onOpen: () => void }) {
  const own = memoryCover(item);
  const { links } = usePostPhotos(own);
  const url = links?.[0] ?? (own.length ? null : memoryPlacePhoto(item) ?? item.photo_url);
  const others = item.people?.length ?? 0;
  return <button type="button" className="relative block aspect-[4/5] w-full overflow-hidden rounded-lg bg-primary-soft text-left shadow-1" aria-label={`Open ${item.title ?? item.name}`} onClick={onOpen}>
    {url && <Media name={own[0] ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-card px-2 py-1 text-xs font-semibold text-foreground">
      {others ? <><Users size={13} aria-hidden /><span className="sr-only">People: </span>{others + 1}</> : item.shared ? <><Users size={13} aria-hidden />Friends</> : <><Lock size={13} aria-hidden />Only you</>}</span>
    <span className="photo-words absolute inset-x-0 bottom-0 block px-3 pb-3 pt-14 [overflow-wrap:anywhere]"><span className="look-heading line-clamp-2 text-subheading">{item.title ?? item.name}</span><span className="block text-xs">{memoryContents(item)}</span></span>
  </button>;
}

/** Save every place I don't have yet, or plan the same day out. */
export function MemoryActions({ item, onSaveAll, onPlan }: { item: FriendActivity; onSaveAll: () => Promise<void>; onPlan: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const stops = item.stops ?? [], left = stops.filter((s) => !s.is_mine).length;
  if (!stops.length) return null;
  const save = async () => {
    setBusy(true); setFailed(false);
    try { await onSaveAll(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return <div className="mt-3">
    <div className="grid grid-cols-2 gap-2">
      {left
        ? <button type="button" className="btn-outline btn-sm min-h-11 text-info" disabled={busy} aria-label={`Save the places in ${item.title}`} onClick={() => void save()}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Bookmark size={16} aria-hidden />}{busy ? 'Saving…' : left === 1 ? 'Save' : left === stops.length ? `Save all ${left}` : `Save ${left} more`}</button>
        : <span role="status" className="inline-flex min-h-11 items-center justify-center gap-1.5 text-small font-semibold text-success"><Check size={16} aria-hidden />In your venues</span>}
      <button type="button" aria-label={`Plan ${item.title}`} onClick={onPlan}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-accent-highlight bg-card text-small font-extrabold text-accent-highlight">Plan this <ArrowRight size={16} aria-hidden /></button>
    </div>
    {failed && <p role="alert" className="mt-2 text-small text-destructive-text">Some places could not be saved. Try again.</p>}
  </div>;
}

/** A memory on the Discover page: one large photo with its name, the bio and the places. The caller draws who and the buttons. */
export function MemoryCard({ item, onOpen, onPlace }: { item: FriendActivity; onOpen: () => void; onPlace: (stop: MemoryStop) => void }) {
  const own = memoryCover(item), stops = item.stops ?? [];
  const { links, failed, retry } = usePostPhotos(own);
  const cover = links?.[0] ?? (own.length ? null : memoryPlacePhoto(item));
  const words = <><span className="look-heading block text-title [overflow-wrap:anywhere]">{item.title}</span><span className="block text-small">{memoryContents(item)}</span></>;
  return <>
    <button type="button" className="-mx-4 mt-3 block w-[calc(100%+2rem)] text-left" aria-label={`Open ${item.title}`} onClick={onOpen}>
      {own.length || cover ? <span className="relative block aspect-[5/4] overflow-hidden bg-muted">
        {cover && <Media name={own[0] ?? ''} url={cover} className="size-full object-cover" />}
        <span className="photo-words absolute inset-x-0 bottom-0 block px-4 pb-4 pt-16">{words}</span>
      </span> : <span className="block bg-primary-soft px-4 py-6 text-primary-soft-foreground">{words}</span>}
    </button>
    {failed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {item.body && <p className="mt-3 line-clamp-3 whitespace-pre-line">{item.body}</p>}
    {stops.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`Places in ${item.title}`}>{stops.slice(0, 3).map((stop) => <li key={stop.id} className="max-w-full">
      <button type="button" className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-ai-soft px-3 text-left text-small font-semibold text-ai-soft-foreground" onClick={() => onPlace(stop)}>
        <MapPin size={15} className="shrink-0" aria-hidden /><span className="min-w-0 truncate">{stop.name}</span>
      </button></li>)}
      {stops.length > 3 && <li><button type="button" className="inline-flex min-h-11 items-center px-2 text-small font-semibold text-ai-soft-foreground" onClick={onOpen}>+{stops.length - 3} more</button></li>}</ul>}
  </>;
}
