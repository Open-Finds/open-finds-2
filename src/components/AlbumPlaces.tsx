import { Bookmark, Check, ChevronRight, MapPin, Pencil, Trash2 } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';
import { clock } from '../lib/albums';
import { suburbOf } from '../lib/venuePage';
import { MoreMenu } from './MoreMenu';
import { ShopPicture } from './ShopPicture';

export type ShopFacts = { photos: number; time?: string; picture: string | null };
/** An album's shops, one row each. The ones with no photo come last, easy to take out: they are often there by mistake (founder, 25 Dec 2026). */
export function AlbumPlaces({ stops, facts, idle, disabled, onPlace, onSave, onWrong, onRemove }: {
  stops: MemoryStop[]; facts: (id: string) => ShopFacts; /** No photo is from it, and it isn't ranked. */ idle: (id: string) => boolean; disabled?: boolean;
  onPlace: (stop: MemoryStop) => void; onSave: (stop: MemoryStop) => void; onWrong: (stop: MemoryStop) => void; onRemove: (stop: MemoryStop) => void;
}) {
  const row = (stop: MemoryStop) => {
    const { photos, time, picture } = facts(stop.id), extra = idle(stop.id);
    return <li key={stop.id} className="flex items-center gap-1 border-b border-border py-2">
      <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onPlace(stop)}>
        <ShopPicture url={picture} className="size-14" />
        <span className="min-w-0"><span className="block font-semibold leading-tight">{stop.name}</span>
          <span className="block text-small text-muted-foreground">{[suburbOf(stop.address).split(',')[0], photos > 0 && `${photos} ${photos === 1 ? 'photo' : 'photos'}`, time && clock(time)].filter(Boolean).join(' · ')}</span>
          {stop.note && <span className="block text-small">{stop.note}</span>}</span></button>
      {extra && stop.can_remove ? <button type="button" className="btn-outline btn-sm min-h-11 shrink-0 text-destructive-text" disabled={disabled} aria-label={`Remove ${stop.name}`} onClick={() => onRemove(stop)}>Remove</button> : <>
        {stop.is_mine ? <span className="grid size-11 shrink-0 place-items-center text-success" role="img" aria-label={`${stop.name} is in your venues`}><Check size={19} aria-hidden /></span>
          : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info" aria-label={`Save ${stop.name}`} onClick={() => onSave(stop)}><Bookmark size={19} aria-hidden /></button>}
        {stop.can_remove && <MoreMenu label={`More for ${stop.name}`} title={stop.name} about={suburbOf(stop.address) || stop.address} disabled={disabled} actions={[
          { label: 'Wrong shop? Change it', icon: Pencil, onChoose: () => onWrong(stop) }, { label: 'Remove from this album', icon: Trash2, danger: true, onChoose: () => onRemove(stop) }]} />}</>}
    </li>;
  };
  const extra = stops.filter((s) => idle(s.id)), main = stops.filter((s) => !idle(s.id));
  return <>
    {main.length > 0 && <ul aria-label="Places" className="mt-2">{main.map(row)}</ul>}
    {extra.length > 0 && <section aria-label="No photos here yet" className="mt-6"><h2 className="look-heading text-heading">No photos here yet</h2>
      <p className="text-small text-muted-foreground">{extra.some((s) => s.can_remove) ? 'They stay out of the ranking. Added one by mistake? Remove it.' : 'Nobody has added a photo from these.'}</p>
      <ul className="mt-1">{extra.map(row)}</ul></section>}
  </>;
}

/** "3 photos have no shop yet": on to giving them one. */
export function ToName({ count, picture, onClick }: { count: number; picture: string | null; onClick: () => void }) {
  return <button type="button" className="mt-3 flex w-full items-center gap-3 rounded-lg bg-info-soft p-3 text-left font-semibold text-info" onClick={onClick}>
    {picture ? <ShopPicture url={picture} className="size-12" /> : <MapPin size={22} className="shrink-0" aria-hidden />}
    <span className="min-w-0 flex-1">{count === 1 ? '1 photo has no shop yet. Add it' : `${count} photos have no shop yet. Add them`}</span><ChevronRight size={20} className="shrink-0" aria-hidden /></button>;
}
