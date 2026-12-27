import { Camera, ChevronRight, Crown, Lock, MapPin, Users, X } from 'lucide-react';
import type { AlbumHighlight, FriendActivity, ReadyPlan } from '../lib/supabase';
import { facesOf, newPhotos, shortDay, type Recap } from '../lib/albums';
import { memoryPlacePhoto } from '../lib/friendActivity';
import { isVideo } from '../lib/postPhotos';
import { TIER_LOOK } from '../lib/ranking';
import { useHold } from '../lib/useHold';
import { usePostPhotos } from '../lib/usePostPhotos';
import { Bubble } from './Bubble';
import { Face, Faces } from './Face';
import { PhotosToCome } from './EmptySide';
import { Media } from './Media';
import { ShopPicture } from './ShopPicture';

type CardProps = { item: FriendActivity; userId: string; day: string; /** Its newest comment and best shops, once they are known. */ best?: AlbumHighlight; onOpen: () => void; onHold?: () => void };

/** Photos first: a video's first picture is a black square more often than not. */
const coverOf = (item: FriendActivity) => { const all = (item.album ?? []).map((p) => p.photo); return all.find((p) => !isVideo(p)) ?? all[0]; };
const names = (item: FriendActivity) => item.title ?? item.name;
/** On an album nobody else is in: who can see it (founder, 26 Dec 2026: private and shared ones are in one list). */
const seenBy = (item: FriendActivity) => item.shared ? 'Friends can see' : 'Only you';
const said = (item: FriendActivity, day: string, fresh: number, solo: boolean) => `Open ${names(item)}, ${shortDay(day)}${solo ? `, ${seenBy(item).toLowerCase()}` : ''}${fresh ? `, ${fresh} new ${fresh === 1 ? 'photo' : 'photos'}` : ''}`;
const about = (item: FriendActivity, day: string, small = false) => { const n = item.album?.length ?? 0; return `${small ? shortDay(day).replace(/^\p{L}+,? /u, '') : shortDay(day)} · ${n} ${n === 1 ? 'photo' : 'photos'}`; };
export const AlbumTag = ({ name, small }: { name: string; small?: boolean }) => <span className={`venue-label album-tag look-heading ${small ? 'album-tag-small' : ''}`}><span className="line-clamp-2">{name}</span></span>;
const Fresh = ({ n, className }: { n: number; className: string }) => n > 0 ? <span className={`photo-chip absolute rounded-full px-2.5 py-1 text-xs font-bold ${className}`}>{n} new</span> : null;
const card = 'block w-full select-none overflow-hidden text-left [-webkit-touch-callout:none]';

/** The newest album, across the page: its cover with the name, what was said last, and who is in it. */
export function AlbumHero({ item, userId, day, best, onOpen, onHold }: CardProps) {
  const cover = coverOf(item), { links } = usePostPhotos(cover ? [cover] : []), url = cover ? links?.[0] : memoryPlacePhoto(item);
  const fresh = newPhotos(item), people = facesOf(item, userId), solo = people.length < 2, Who = item.shared ? Users : Lock, bare = !cover && !url;
  return <button type="button" aria-label={said(item, day, fresh, solo)} {...useHold(onOpen, onHold)} className={`album-hero relative mt-3 h-60 rounded-lg bg-ai-soft ${card}`}>
    {url && <Media name={cover ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
    {bare ? <PhotosToCome line /> : <span aria-hidden className="photo-fades absolute inset-0" />}
    <Fresh n={fresh} className="left-3 top-3.5" /><AlbumTag name={names(item)} />
    <span className="absolute inset-x-3.5 bottom-3 block">
      {best?.said && <Bubble by={best.said_by!} text={best.said} className="mb-2 pr-10" />}
      <span className={`${bare ? '' : 'album-line'} flex min-h-8 items-center gap-1.5 text-small font-semibold`}>{solo && <><Who size={16} aria-hidden />{seenBy(item)} ·</>}
        <span className="min-w-0 flex-1 truncate">{about(item, day)}</span>{!solo && <Faces people={people} className="size-7 text-xs" />}</span></span>
  </button>;
}

/** The best of an album in one line: its ranking, what was said last, or how many places it has. */
function Best({ item, best, solo, link }: { item: FriendActivity; best?: AlbumHighlight; solo: boolean; link: (photo: string) => string | null | undefined }) {
  const top = best?.best ?? [], pictures = top.map((b) => (b.photo ? link(b.photo) : null) ?? b.photo_url), shown = 'relative size-9 shrink-0 overflow-hidden rounded-md';
  const picture = (i: number) => <span key={i} className={shown}>{top[i].photo && isVideo(top[i].photo!) && pictures[i] ? <Media name={top[i].photo!} url={pictures[i]!} className="size-full object-cover" /> : <ShopPicture url={pictures[i] ?? null} className="size-full rounded-none" />}</span>;
  const places = item.stops?.length ?? 0;
  if (top.length && best!.tiers) { const tier = top[0].tier;
    return <><span className={`look-heading grid h-9 w-8 shrink-0 place-items-center rounded-md text-heading ${TIER_LOOK[tier]}`}>{tier}</span>{top.flatMap((b, i) => b.tier === tier ? [picture(i)] : [])}</>; }
  if (top.length) return <><Crown size={20} strokeWidth={2.5} className="shrink-0 text-info" />{picture(0)}<strong className="truncate text-small">{top[0].name}</strong></>;
  if (best?.said) return <><Face name={best.said_by!} className="size-6 text-xs" /><span className="min-w-0 truncate rounded-md rounded-bl-sm bg-muted px-2.5 py-1 text-small">{best.said}</span></>;
  return places || solo ? <><MapPin size={18} className="shrink-0 text-info" /><span className="truncate text-small">{places ? `${places} ${places === 1 ? 'place' : 'places'}` : 'No places yet'}</span></> : <span className="truncate text-small text-muted-foreground">No comments yet</span>;
}

/** An album as a card. Every one is the same size, so they line up (founder, 26 Dec 2026). */
export function AlbumCard({ item, userId, day, best, onOpen, onHold }: CardProps) {
  const cover = coverOf(item), wanted = [...(cover ? [cover] : []), ...(best?.best ?? []).flatMap((b) => b.photo ?? [])], { links } = usePostPhotos(wanted);
  const link = (photo: string) => links?.[wanted.indexOf(photo)], url = cover ? link(cover) : memoryPlacePhoto(item) ?? item.photo_url;
  const people = facesOf(item, userId), solo = people.length < 2, fresh = newPhotos(item), Who = item.shared ? Users : Lock;
  return <button type="button" aria-label={said(item, day, fresh, solo)} {...useHold(onOpen, onHold)} className={`rounded-lg border border-border bg-card ${card}`}>
    <span className="relative block aspect-[1/.92] bg-ai-soft">{url && <Media name={cover ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
      {!cover && !url && <span aria-hidden className="absolute inset-0 grid place-items-center text-ai"><Camera size={32} /></span>}
      <AlbumTag small name={names(item)} /><Fresh n={fresh} className="bottom-2 left-2" />
      <span className="absolute bottom-2 right-2">{solo ? <span className="photo-chip flex items-center gap-1 rounded-full px-2.5 py-1 text-small font-semibold"><Who size={14} aria-hidden />{seenBy(item)}</span> : <Faces people={people} className="size-7 text-xs" />}</span></span>
    <span aria-hidden className="flex h-12 items-center gap-1.5 overflow-hidden px-2 pt-1"><Best item={item} best={best} solo={solo} link={link} /></span>
    <span className="block truncate px-2.5 pb-2.5 pt-1 text-small text-muted-foreground">{about(item, day, true)}</span>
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
    <button type="button" className="btn-outline btn-sm shrink-0" aria-label={`Add photos from ${plan.title}`} onClick={onAdd}>Add photos</button>
    <button type="button" className="absolute right-0 top-0 grid size-11 place-items-center rounded-full text-muted-foreground" aria-label={`No album for ${plan.title}`} onClick={onSkip}><X size={17} aria-hidden /></button>
  </section>;
}

export function RecapLink({ recap, onOpen }: { recap: Recap; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="mt-7 flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg bg-ai px-5 py-3 text-left text-ai-foreground shadow-2">
    <span className="min-w-0 flex-1"><span className="look-heading block text-heading">{recap.month} with friends</span><span className="block text-small">Your month in one picture</span></span><ChevronRight size={24} aria-hidden /></button>;
}
