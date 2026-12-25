import type { ReactNode } from 'react';
import { Bookmark, BookmarkCheck, ChevronRight, Info, MapPin, Pencil, Trash2 } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';
import { suburbOf } from '../lib/venuePage';
import { MoreMenu } from './MoreMenu';
import { ShopPicture } from './ShopPicture';

export type ShopFacts = { photos: number; comments: number; picture: string | null; /** My letter or number for it. */ badge?: ReactNode };
const count = (n: number, what: string) => n > 0 && `${n} ${n === 1 ? what : `${what}s`}`;
/** An album's shops, one row each. The ones with no photo come last, easy to take out: they are often there by mistake (founder, 25 Dec 2026). */
export function AlbumPlaces({ stops, facts, idle, disabled, onOpen, onPlace, onSave, onWrong, onRemove }: {
  stops: MemoryStop[]; facts: (id: string) => ShopFacts; /** No photo is from it, and it isn't ranked. */ idle: (id: string) => boolean; disabled?: boolean;
  /** Its photos. */ onOpen: (stop: MemoryStop) => void; /** The shop itself. */ onPlace: (stop: MemoryStop) => void;
  onSave: (stop: MemoryStop) => void; onWrong: (stop: MemoryStop) => void; onRemove: (stop: MemoryStop) => void;
}) {
  const row = (stop: MemoryStop) => {
    const { photos, comments, picture, badge } = facts(stop.id), about = [count(photos, 'photo'), count(comments, 'comment')].filter(Boolean).join(', ') || suburbOf(stop.address).split(',')[0];
    return <li key={stop.id} className="flex items-center gap-1 border-b border-border py-2">
      <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => photos ? onOpen(stop) : onPlace(stop)}>
        <ShopPicture url={picture} className="size-14" />
        <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{stop.name}{stop.is_mine && <BookmarkCheck size={15} className="ml-1.5 inline align-[-2px] text-success" role="img" aria-label="in your venues" />}</span><span className="block text-small text-muted-foreground">{about}</span>
          {stop.note && <span className="block text-small">{stop.note}</span>}</span>{badge}</button>
      {idle(stop.id) && stop.can_remove ? <button type="button" className="btn-outline btn-sm min-h-11 shrink-0 text-destructive-text" disabled={disabled} aria-label={`Remove ${stop.name}`} onClick={() => onRemove(stop)}>Remove</button>
        : <MoreMenu label={`More for ${stop.name}`} title={stop.name} about={`${suburbOf(stop.address) || stop.address}${stop.is_mine ? '. In your venues.' : ''}`} disabled={disabled} actions={[
          { label: 'About this shop', icon: Info, onChoose: () => onPlace(stop) },
          ...(stop.is_mine ? [] : [{ label: 'Save to my venues', icon: Bookmark, onChoose: () => onSave(stop) }]),
          ...(stop.can_remove ? [{ label: 'Wrong shop? Change it', icon: Pencil, onChoose: () => onWrong(stop) }, { label: 'Remove from this album', icon: Trash2, danger: true, onChoose: () => onRemove(stop) }] : [])]} />}
    </li>;
  };
  const extra = stops.filter((s) => idle(s.id)), main = stops.filter((s) => !idle(s.id));
  return <>
    {main.length > 0 && <ul aria-label="Places">{main.map(row)}</ul>}
    {extra.length > 0 && <section aria-label="No photos here yet" className="mt-5"><h2 className="look-heading text-heading">No photos here yet</h2>
      <p className="text-small text-muted-foreground">{extra.some((s) => s.can_remove) ? 'They stay out of the ranking. Added one by mistake? Remove it.' : 'Nobody has added a photo from these.'}</p>
      <ul className="mt-1">{extra.map(row)}</ul></section>}
  </>;
}

/** "3 photos have no shop yet": on to giving them one. */
export function ToName({ count: n, picture, onClick }: { count: number; picture: string | null; onClick: () => void }) {
  return <button type="button" className="mt-3 flex w-full items-center gap-3 rounded-lg bg-info-soft p-3 text-left font-semibold text-info" onClick={onClick}>
    {picture ? <ShopPicture url={picture} className="size-12" /> : <MapPin size={22} className="shrink-0" aria-hidden />}
    <span className="min-w-0 flex-1">{n === 1 ? '1 photo has no shop yet. Add it' : `${n} photos have no shop yet. Add them`}</span><ChevronRight size={20} className="shrink-0" aria-hidden /></button>;
}
