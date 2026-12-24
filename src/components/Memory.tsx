import { useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Bookmark, Check, Loader2, Lock, MapPin, Users } from 'lucide-react';
import type { FriendActivity, MemoryStop } from '../lib/supabase';
import { memoryContents, memoryCover, memoryPlacePhoto } from '../lib/friendActivity';
import { usePostPhotos } from '../lib/usePostPhotos';
import { isVideo } from '../lib/postPhotos';
import { Media } from './Media';
import { PersonInitial } from './PersonInitial';

/** First letters, overlapping. */
export function People({ people }: { people: { id: string; name: string }[] }) {
  return <span className="flex shrink-0 -space-x-3" aria-hidden>{people.slice(0, 4).map((p) => <span key={p.id} className="rounded-full border-2 border-card"><PersonInitial name={p.name} /></span>)}
    {people.length > 4 && <span className="grid size-11 place-items-center rounded-full border-2 border-card bg-muted text-small font-bold">+{people.length - 4}</span>}</span>;
}

/** An album on My memories. Press and hold it (or right-click, or the menu key) for `onHold`: hide, delete or leave (founder, 18 Dec). */
export function MemoryTile({ item, onOpen, onHold }: { item: FriendActivity; onOpen: () => void; onHold?: () => void }) {
  const own = memoryCover(item);
  const { links } = usePostPhotos(own);
  const url = links?.[0] ?? (own.length ? null : memoryPlacePhoto(item) ?? item.photo_url);
  const others = item.people?.length ?? 0;
  const timer = useRef<number>();
  const from = useRef<{ x: number; y: number } | null>(null);
  /** The hold opened the menu, so the tap that ends it must not open the album too. */
  const held = useRef(false);
  const stop = () => { window.clearTimeout(timer.current); from.current = null; };
  // A phone's long press can bring both the timer and a context menu: opening the same menu twice is harmless.
  const hold = () => { if (!onHold) return; if (!held.current) navigator.vibrate?.(15); held.current = true; stop(); onHold(); };
  return <button type="button" className="relative block aspect-[4/5] w-full select-none overflow-hidden rounded-lg bg-primary-soft text-left shadow-1 [-webkit-touch-callout:none]"
    aria-label={`Open ${item.title ?? item.name}`} aria-keyshortcuts={onHold ? 'Shift+F10' : undefined}
    onPointerDown={(e) => { if (!onHold) return; held.current = false; from.current = { x: e.clientX, y: e.clientY }; window.clearTimeout(timer.current); timer.current = window.setTimeout(hold, 500); }}
    // Scrolling the list is not holding.
    onPointerMove={(e) => { if (from.current && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10) stop(); }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onContextMenu={(e) => { if (!onHold) return; e.preventDefault(); if (!from.current) held.current = false; hold(); }}
    onKeyDown={(e) => { if (onHold && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); held.current = false; hold(); } }}
    onClick={() => { if (held.current) { held.current = false; return; } onOpen(); }}>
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

/** The pictures of a post: one large, two side by side, or a collage of three with how many more. Nothing when it has none. */
export function MemoryPictures({ item, onOpen, label, children }: { item: FriendActivity; onOpen: () => void; label: string; children?: ReactNode }) {
  const album = item.album ?? [];
  const own = memoryCover(item);
  // Photos first: a video's first picture is a black square more often than not.
  const shown = album.length ? [...album.filter((p) => !isVideo(p.photo)), ...album.filter((p) => isVideo(p.photo))].slice(0, 3).map((p) => p.photo) : own;
  const { links, failed, retry } = usePostPhotos(shown);
  const placePhoto = shown.length ? null : memoryPlacePhoto(item);
  const more = album.length - shown.length;
  if (!shown.length && !placePhoto && !children) return null;
  return <>
    <button type="button" className="-mx-4 mt-3 block w-[calc(100%+2rem)] text-left" aria-label={label} onClick={onOpen}>
      {shown.length > 1 ? <span className={`grid aspect-[5/4] gap-0.5 overflow-hidden bg-muted ${shown.length > 2 ? 'grid-cols-[2fr_1fr] grid-rows-2' : 'grid-cols-2'}`}>
          {shown.map((name, i) => <span key={name} className={`relative block overflow-hidden bg-muted ${i === 0 && shown.length > 2 ? 'row-span-2' : ''}`}>
            {links?.[i] && <Media name={name} url={links[i]!} className="absolute inset-0 size-full object-cover" />}
            {i === shown.length - 1 && more > 0 && <span className="photo-more absolute inset-0 grid place-items-center text-title font-extrabold">+{more}</span>}
          </span>)}
        </span>
        : shown.length || placePhoto ? <span className="relative block aspect-[5/4] overflow-hidden bg-muted">
          {(links?.[0] ?? placePhoto) && <Media name={shown[0] ?? ''} url={(links?.[0] ?? placePhoto)!} className="size-full object-cover" />}
        </span> : null}
      {children}
    </button>
    {failed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
  </>;
}

/**
 * A memory on the Discover page, the same for every post (founder, 18 Dec): its pictures first (one large, two side by
 * side, or a collage of three with how many more), then its name and the caption under them, then the places.
 * Tapping the pictures opens the album. The caller draws who and the buttons.
 */
export function MemoryCard({ item, onOpen, onPlace }: { item: FriendActivity; onOpen: () => void; onPlace: (stop: MemoryStop) => void }) {
  const stops = item.stops ?? [];
  return <>
    <MemoryPictures item={item} onOpen={onOpen} label={`Open ${item.title}`}>
      <span className="block px-4 pt-3"><span className="look-heading block text-title [overflow-wrap:anywhere]">{item.title}</span><span className="block text-small text-muted-foreground">{memoryContents(item)}</span></span>
    </MemoryPictures>
    {item.body && <p className="mt-2 line-clamp-4 whitespace-pre-line">{item.body}</p>}
    {stops.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`Places in ${item.title}`}>{stops.slice(0, 3).map((stop) => <li key={stop.id} className="max-w-full">
      <button type="button" className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-ai-soft px-3 text-left text-small font-semibold text-ai-soft-foreground" onClick={() => onPlace(stop)}>
        <MapPin size={15} className="shrink-0" aria-hidden /><span className="min-w-0 truncate">{stop.name}</span>
      </button></li>)}
      {stops.length > 3 && <li><button type="button" className="inline-flex min-h-11 items-center px-2 text-small font-semibold text-ai-soft-foreground" onClick={onOpen}>+{stops.length - 3} more</button></li>}</ul>}
  </>;
}
