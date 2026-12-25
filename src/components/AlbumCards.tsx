import { Camera, ChevronRight, X } from 'lucide-react';
import type { FriendActivity, ReadyPlan } from '../lib/supabase';
import { facesOf, newPhotos, shortDay, type Recap } from '../lib/albums';
import { memoryPlacePhoto } from '../lib/friendActivity';
import { isVideo } from '../lib/postPhotos';
import { useHold } from '../lib/useHold';
import { usePostPhotos } from '../lib/usePostPhotos';
import { Faces } from './Face';
import { Media } from './Media';

type CardProps = { item: FriendActivity; userId: string; day: string; onOpen: () => void; onHold?: () => void };

/** Photos first: a video's first picture is a black square more often than not. */
const pictures = (item: FriendActivity, n: number) => {
  const all = (item.album ?? []).map((p) => p.photo);
  return [...all.filter((p) => !isVideo(p)), ...all.filter(isVideo)].slice(0, n);
};
const names = (item: FriendActivity) => item.title ?? item.name;
const said = (item: FriendActivity, day: string, fresh: number) => `Open ${names(item)}, ${shortDay(day)}${fresh ? `, ${fresh} new ${fresh === 1 ? 'photo' : 'photos'}` : ''}`;
const Fresh = ({ n, className }: { n: number; className: string }) => n > 0 ? <span className={`absolute rounded-full bg-ai px-3 py-1 text-xs font-bold text-ai-foreground ${className}`}>{n} new{n === 1 ? ' photo' : ' photos'}</span> : null;

/** The newest album, across the page: its cover, and a few prints dropped on it. */
export function AlbumHero({ item, userId, day, onOpen, onHold }: CardProps) {
  const shown = pictures(item, 4), { links } = usePostPhotos(shown);
  const cover = links?.[0] ?? (shown.length ? null : memoryPlacePhoto(item));
  const prints = shown.slice(1), turns = ['-rotate-[9deg] mb-1', 'rotate-3', 'rotate-[11deg] mb-1'];
  const fresh = newPhotos(item);
  return <button type="button" aria-label={said(item, day, fresh)} {...useHold(onOpen, onHold)} className="relative mt-5 block w-full select-none pb-4 text-left [-webkit-touch-callout:none]">
    <span className="relative block aspect-[7/6] max-h-96 w-full overflow-hidden rounded-lg bg-primary-soft shadow-3">
      {cover && <Media name={shown[0] ?? ''} url={cover} className="absolute inset-0 size-full object-cover" />}
      <span className={`photo-words absolute inset-x-0 bottom-0 block px-4 pb-6 pt-28 ${prints.length ? 'pr-44' : ''}`}>
        <span className="look-heading line-clamp-3 text-title [overflow-wrap:anywhere]">{names(item)}</span>
        <span className="mt-2 block"><Faces people={facesOf(item, userId)} className="size-9" /></span>
        <span className="mt-1.5 block text-small font-semibold">{shortDay(day)}</span></span>
    </span>
    <Fresh n={fresh} className="left-3 top-3 text-small" />
    {prints.length > 0 && <span aria-hidden className="absolute bottom-0 right-2 flex items-end -space-x-7">{prints.map((name, i) => <span key={name} className={`relative block h-24 w-[4.75rem] overflow-hidden rounded-sm border-4 border-card bg-muted shadow-3 ${turns[i]}`}>
      {links?.[i + 1] && <Media name={name} url={links[i + 1]!} className="size-full object-cover" />}</span>)}</span>}
  </button>;
}

const TINTS = [['bg-info-soft', 'bg-primary-soft'], ['bg-ai-soft', 'bg-destructive-soft'], ['bg-primary-soft', 'bg-success-soft'], ['bg-warning-soft', 'bg-ai-soft']];
/** An album as a small pile of prints. */
export function AlbumStack({ item, userId, day, index, onOpen, onHold }: CardProps & { index: number }) {
  const shown = pictures(item, 1), { links } = usePostPhotos(shown);
  const url = links?.[0] ?? (shown.length ? null : memoryPlacePhoto(item) ?? item.photo_url);
  const [under, over] = TINTS[index % TINTS.length], fresh = newPhotos(item);
  // Tall and short by turns, so the page isn't a grid of equal boxes.
  const tall = index % 4 === 0 || index % 4 === 3;
  return <button type="button" aria-label={said(item, day, fresh)} {...useHold(onOpen, onHold)} className="block w-full select-none text-left [-webkit-touch-callout:none]">
    <span className={`relative block ${tall ? 'h-52' : 'h-44'}`}>
      <span aria-hidden className={`absolute inset-1.5 rounded-lg border border-border ${under} ${index % 2 ? '-rotate-[5deg]' : 'rotate-[5deg]'}`} />
      <span aria-hidden className={`absolute inset-1.5 rounded-lg border border-border ${over} ${index % 2 ? 'rotate-3' : '-rotate-3'}`} />
      <span className="absolute inset-1.5 block overflow-hidden rounded-md border-4 border-card bg-muted shadow-2">{url && <Media name={shown[0] ?? ''} url={url} className="size-full object-cover" />}</span>
      <Fresh n={fresh} className="left-4 top-4" />
      <span className="absolute bottom-4 right-4"><Faces people={facesOf(item, userId)} className="size-7 text-xs" /></span>
    </span>
    <span className="look-heading line-clamp-2 block px-2 pt-1.5 text-subheading [overflow-wrap:anywhere]">{names(item)}</span>
    <span className="block px-2 text-small text-muted-foreground">{shortDay(day)}</span>
  </button>;
}

/** A plan that has just ended: its album is one tap away, with the people and places already in. */
export function ReadyAlbum({ plan, yesterday, onAdd, onSkip }: { plan: ReadyPlan; yesterday: string; onAdd: () => void; onSkip: () => void }) {
  return <section aria-label={`${plan.title}, album ready`} className="relative mt-5 flex items-center gap-3 rounded-lg border border-border bg-card py-3 pl-3 pr-12">
    <span aria-hidden className="relative size-12 shrink-0">
      <span className="absolute inset-y-1 left-0.5 right-2 -rotate-[9deg] rounded-sm border-2 border-dashed border-primary-text" />
      <span className="absolute inset-y-1 left-2 right-0.5 grid rotate-6 place-items-center rounded-sm border-2 border-dashed border-primary-text bg-primary-soft text-primary-text"><Camera size={19} /></span></span>
    <span className="min-w-0 flex-1"><strong className="line-clamp-2 [overflow-wrap:anywhere]">{plan.title}</strong>
      <span className="block text-small text-muted-foreground">{plan.day === yesterday ? 'Finished yesterday' : `Finished ${shortDay(`${plan.day}T12:00`)}`}. Album ready.</span></span>
    <button type="button" className="btn-outline btn-sm min-h-11 shrink-0" aria-label={`Add photos from ${plan.title}`} onClick={onAdd}>Add photos</button>
    <button type="button" className="absolute right-0 top-0 grid size-11 place-items-center rounded-full text-muted-foreground" aria-label={`No album for ${plan.title}`} onClick={onSkip}><X size={17} aria-hidden /></button>
  </section>;
}

export function RecapLink({ recap, onOpen }: { recap: Recap; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="mt-7 flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg bg-ai px-5 py-3 text-left text-ai-foreground shadow-2">
    <span className="min-w-0 flex-1"><span className="look-heading block text-heading">{recap.month} with mates</span><span className="block text-small">Your month in one picture</span></span><ChevronRight size={24} aria-hidden /></button>;
}
